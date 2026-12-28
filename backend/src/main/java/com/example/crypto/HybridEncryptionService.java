package com.example.crypto;

import com.nimbusds.jose.*;
import com.nimbusds.jose.crypto.RSADecrypter;
import com.nimbusds.jose.crypto.RSAEncrypter;
import com.nimbusds.jose.jwk.KeyUse;
import com.nimbusds.jose.jwk.RSAKey;
import jakarta.enterprise.context.ApplicationScoped;
import jakarta.inject.Inject;

import java.text.ParseException;

@ApplicationScoped
public class HybridEncryptionService {

    private static final long MAX_SKEW_MILLIS = 60_000;
    private static final int MAX_REMEMBERED_NONCES = 100_000;

    private final ReplayCache replayCache =
            new ReplayCache(MAX_SKEW_MILLIS, MAX_REMEMBERED_NONCES, System::currentTimeMillis);

    @Inject
    RSAKeyManager keyManager;
    
    /**
     * Decrypts a request JWE. Only RSA-OAEP-256 with A256GCM and no compression is accepted.
     * The protected header, which GCM authenticates, must name the response key ({@code rkt}, its
     * RFC 7638 thumbprint) and carry a fresh {@code ts} with a {@code nonce} not seen before.
     */
    public String decryptRequest(String jweToken, RSAKey responseKey) throws Exception {
        JWEObject jweObject = JWEObject.parse(jweToken);
        JWEHeader header = jweObject.getHeader();

        if (!JWEAlgorithm.RSA_OAEP_256.equals(header.getAlgorithm())
                || !EncryptionMethod.A256GCM.equals(header.getEncryptionMethod())
                || header.getCompressionAlgorithm() != null) {
            throw new IllegalArgumentException("Unsupported JWE header");
        }

        jweObject.decrypt(new RSADecrypter(keyManager.getPrivateKey()));

        if (!responseKey.computeThumbprint().toString().equals(header.getCustomParam("rkt"))) {
            throw new IllegalArgumentException("Response key does not match the request");
        }
        if (!(header.getCustomParam("ts") instanceof Number ts)
                || !(header.getCustomParam("nonce") instanceof String nonce)
                || nonce.length() < 16 || nonce.length() > 128) {
            throw new IllegalArgumentException("Missing ts or nonce in protected header");
        }
        replayCache.accept(nonce, ts.longValue());

        return jweObject.getPayload().toString();
    }

    /** Parses the caller's response key: a public RSA encryption key of 2048 to 4096 bits. */
    public RSAKey parseFrontendKey(String jwkJson) throws ParseException {
        RSAKey key = RSAKey.parse(jwkJson);
        if (key.isPrivate()
                || key.size() < 2048
                || key.size() > 4096
                || !KeyUse.ENCRYPTION.equals(key.getKeyUse())
                || !JWEAlgorithm.RSA_OAEP_256.equals(key.getAlgorithm())) {
            throw new IllegalArgumentException("Unsupported frontend key");
        }
        return key;
    }

    public String encryptResponse(String jsonPayload, RSAKey frontendKey) throws JOSEException {
        JWEHeader header = new JWEHeader.Builder(JWEAlgorithm.RSA_OAEP_256, EncryptionMethod.A256GCM)
                .keyID(frontendKey.getKeyID())
                .build();
        JWEObject jweObject = new JWEObject(header, new Payload(jsonPayload));
        jweObject.encrypt(new RSAEncrypter(frontendKey.toRSAPublicKey()));
        return jweObject.serialize();
    }
}
