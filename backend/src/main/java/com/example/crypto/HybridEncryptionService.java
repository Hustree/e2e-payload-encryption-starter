package com.example.crypto;

import com.nimbusds.jose.*;
import com.nimbusds.jose.crypto.RSADecrypter;
import com.nimbusds.jose.crypto.RSAEncrypter;
import com.nimbusds.jose.jwk.KeyUse;
import com.nimbusds.jose.jwk.RSAKey;
import jakarta.enterprise.context.ApplicationScoped;
import jakarta.inject.Inject;

import java.text.ParseException;
import java.time.Instant;

@ApplicationScoped
public class HybridEncryptionService {

    private static final long MAX_SKEW_MILLIS = 60_000;

    @Inject
    RSAKeyManager keyManager;
    
    /**
     * Decrypts a request JWE. Only RSA-OAEP-256 with A256GCM and no compression is accepted.
     * Freshness is read from the protected header, which GCM authenticates.
     */
    public String decryptRequest(String jweToken) throws Exception {
        JWEObject jweObject = JWEObject.parse(jweToken);
        JWEHeader header = jweObject.getHeader();

        if (!JWEAlgorithm.RSA_OAEP_256.equals(header.getAlgorithm())
                || !EncryptionMethod.A256GCM.equals(header.getEncryptionMethod())
                || header.getCompressionAlgorithm() != null) {
            throw new IllegalArgumentException("Unsupported JWE header");
        }

        jweObject.decrypt(new RSADecrypter(keyManager.getPrivateKey()));

        if (!(header.getCustomParam("ts") instanceof Number ts)
                || !(header.getCustomParam("nonce") instanceof String)
                || Math.abs(Instant.now().toEpochMilli() - ts.longValue()) > MAX_SKEW_MILLIS) {
            throw new IllegalArgumentException("Missing or stale ts/nonce in protected header");
        }

        return jweObject.getPayload().toString();
    }

    /** Parses the caller's response key: a public RSA encryption key of at least 2048 bits. */
    public RSAKey parseFrontendKey(String jwkJson) throws ParseException {
        RSAKey key = RSAKey.parse(jwkJson);
        if (key.isPrivate()
                || key.size() < 2048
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
