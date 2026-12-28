package com.example.resource;

import com.nimbusds.jose.*;
import com.nimbusds.jose.crypto.RSADecrypter;
import com.nimbusds.jose.crypto.RSAEncrypter;
import com.nimbusds.jose.jwk.KeyUse;
import com.nimbusds.jose.jwk.RSAKey;
import com.nimbusds.jose.jwk.gen.RSAKeyGenerator;
import com.nimbusds.jose.util.Base64URL;
import com.nimbusds.jose.util.JSONObjectUtils;
import io.quarkus.test.junit.QuarkusTest;
import io.restassured.response.Response;
import org.junit.jupiter.api.BeforeAll;
import org.junit.jupiter.api.Test;

import java.util.Map;
import java.util.UUID;

import static io.restassured.RestAssured.given;
import static org.junit.jupiter.api.Assertions.*;

@QuarkusTest
class EncryptedLoanResourceTest {

    private static final String LOAN = "{\"customerId\":\"CUST-1\",\"amount\":25000}";
    private static RSAKey frontendKey;

    @BeforeAll
    static void generateFrontendKey() throws Exception {
        frontendKey = new RSAKeyGenerator(2048)
                .keyID("frontend-test")
                .keyUse(KeyUse.ENCRYPTION)
                .algorithm(JWEAlgorithm.RSA_OAEP_256)
                .generate();
    }

    private static RSAKey backendKey() throws Exception {
        String jwks = given().get("/.well-known/jwks.json").asString();
        return com.nimbusds.jose.jwk.JWKSet.parse(jwks).getKeys().get(0).toRSAKey();
    }

    private static String jwe(JWEAlgorithm alg, EncryptionMethod enc, Long ts, String plaintext) throws Exception {
        JWEHeader.Builder header = new JWEHeader.Builder(alg, enc);
        header.customParam("rkt", frontendKey.computeThumbprint().toString());
        if (ts != null) {
            header.customParam("ts", ts).customParam("nonce", UUID.randomUUID().toString());
        }
        JWEObject object = new JWEObject(header.build(), new Payload(plaintext));
        object.encrypt(new RSAEncrypter(backendKey()));
        return object.serialize();
    }

    private static String validJwe(String plaintext) throws Exception {
        return jwe(JWEAlgorithm.RSA_OAEP_256, EncryptionMethod.A256GCM, System.currentTimeMillis(), plaintext);
    }

    private static Response submit(Map<String, Object> body, String frontendJwk) {
        var request = given().contentType("application/json").body(body);
        if (frontendJwk != null) {
            request.header("X-Frontend-Public-Key", frontendJwk);
        }
        return request.post("/api/encrypted/loan");
    }

    private static Response submit(String jwe) {
        return submit(Map.of("jwe", jwe), frontendKey.toPublicJWK().toJSONString());
    }

    private static Map<String, Object> decrypt(Response response) throws Exception {
        JWEObject object = JWEObject.parse(response.jsonPath().getString("jwe"));
        object.decrypt(new RSADecrypter(frontendKey));
        return JSONObjectUtils.parse(object.getPayload().toString());
    }

    @Test
    void validRequest_returnsEncryptedSuccess() throws Exception {
        Response response = submit(validJwe(LOAN));
        assertEquals(201, response.statusCode());
        assertEquals("SUCCESS", decrypt(response).get("status"));
    }

    @Test
    void missingTimestamp_isRejected() throws Exception {
        String jwe = jwe(JWEAlgorithm.RSA_OAEP_256, EncryptionMethod.A256GCM, null, LOAN);
        assertEquals(400, submit(jwe).statusCode());
    }

    @Test
    void staleTimestamp_isRejectedEvenWithFreshBodyAad() throws Exception {
        String jwe = jwe(JWEAlgorithm.RSA_OAEP_256, EncryptionMethod.A256GCM,
                System.currentTimeMillis() - 120_000, LOAN);
        Map<String, Object> body = Map.of("jwe", jwe,
                "aad", Map.of("nonce", "x", "ts", System.currentTimeMillis()));
        assertEquals(400, submit(body, frontendKey.toPublicJWK().toJSONString()).statusCode());
    }

    @Test
    void sha1Oaep_isRejected() throws Exception {
        String jwe = jwe(JWEAlgorithm.parse("RSA-OAEP"), EncryptionMethod.A256GCM, System.currentTimeMillis(), LOAN);
        assertEquals(400, submit(jwe).statusCode());
    }

    @Test
    void otherContentEncryption_isRejected() throws Exception {
        String jwe = jwe(JWEAlgorithm.RSA_OAEP_256, EncryptionMethod.A128GCM, System.currentTimeMillis(), LOAN);
        assertEquals(400, submit(jwe).statusCode());
    }

    @Test
    void missingFrontendKey_isRejected() throws Exception {
        assertEquals(400, submit(Map.of("jwe", validJwe(LOAN)), null).statusCode());
    }

    @Test
    void weakFrontendKey_isRejected() throws Exception {
        RSAKey weak = new RSAKeyGenerator(1024, true)
                .keyUse(KeyUse.ENCRYPTION).algorithm(JWEAlgorithm.RSA_OAEP_256).generate();
        Response response = submit(Map.of("jwe", validJwe(LOAN)), weak.toPublicJWK().toJSONString());
        assertEquals(400, response.statusCode());
    }

    @Test
    void parseError_doesNotLeakDetail() throws Exception {
        Response response = submit(validJwe("not-json"));
        assertEquals(400, response.statusCode());
        assertEquals("Request could not be processed", decrypt(response).get("message"));
    }

    @Test
    void serverOwnedFields_cannotBeSetByClient() throws Exception {
        Response response = submit(validJwe(
                "{\"customerId\":\"CUST-1\",\"amount\":1,\"applicationId\":\"mine\",\"status\":\"APPROVED\"}"));
        @SuppressWarnings("unchecked")
        Map<String, Object> processed = (Map<String, Object>) decrypt(response).get("processedData");
        assertEquals("RECEIVED", processed.get("status"));
        assertNotEquals("mine", processed.get("applicationId"));
    }

    @Test
    void legacyUnauthenticatedCiphertext_isRejected() {
        Response response = submit(Map.of("encryptedData", "AAAAAAAAAAAAAAAAAAAAAA=="),
                frontendKey.toPublicJWK().toJSONString());
        assertEquals(400, response.statusCode());
    }

    @Test
    void replayedRequest_isRejected() throws Exception {
        String captured = validJwe(LOAN);
        assertEquals(201, submit(captured).statusCode());

        Response replay = submit(captured);
        assertEquals(400, replay.statusCode());
        assertEquals("Request could not be processed", decrypt(replay).get("message"));
    }

    @Test
    void capturedRequest_cannotBeAnsweredToAnotherKey() throws Exception {
        RSAKey attacker = new RSAKeyGenerator(2048)
                .keyUse(KeyUse.ENCRYPTION).algorithm(JWEAlgorithm.RSA_OAEP_256).generate();
        // Sent with the attacker's key before the server has ever seen it, so only the binding can stop it.
        Response response = submit(Map.of("jwe", validJwe(LOAN)), attacker.toPublicJWK().toJSONString());
        assertEquals(400, response.statusCode());

        JWEObject object = JWEObject.parse(response.jsonPath().getString("jwe"));
        object.decrypt(new RSADecrypter(attacker));
        assertFalse(object.getPayload().toString().contains("CUST-1"));
    }

    @Test
    void oversizedFrontendKey_isRejected() throws Exception {
        byte[] modulus = new byte[2048]; // 16384 bits
        new java.util.Random(1).nextBytes(modulus);
        modulus[0] |= (byte) 0x80;
        modulus[modulus.length - 1] |= 1;
        RSAKey huge = new RSAKey.Builder(Base64URL.encode(modulus), Base64URL.encode(new byte[] {1, 0, 1}))
                .keyUse(KeyUse.ENCRYPTION).algorithm(JWEAlgorithm.RSA_OAEP_256).build();
        Response response = submit(Map.of("jwe", validJwe(LOAN)), huge.toJSONString());
        assertEquals(400, response.statusCode());
        assertEquals("Missing or unsupported X-Frontend-Public-Key", response.jsonPath().getString("message"));
    }

    @Test
    void nonNumericAmount_isRejected() throws Exception {
        Response response = submit(validJwe("{\"customerId\":\"CUST-1\",\"amount\":\"NaN\"}"));
        assertEquals(400, response.statusCode());
        assertEquals("Loan amount must be greater than 0", decrypt(response).get("message"));
    }

    @Test
    void decryptionOracleEndpoint_doesNotExist() {
        int status = given().contentType("application/json").body("{\"encryptedData\":\"AAAA\"}")
                .post("/api/encrypted/test-decrypt").statusCode();
        assertTrue(status == 404 || status == 405, "status was " + status);
    }

    @Test
    void jwks_servesPublicKeyWithPerStartKidAndNoCaching() {
        Response response = given().get("/.well-known/jwks.json");
        assertNull(response.jsonPath().getString("keys[0].d"));
        assertNotEquals("2de32220-95a6-476f-8a35-749ba008185f", response.jsonPath().getString("keys[0].kid"));
        assertEquals("no-store", response.header("Cache-Control"));
    }
}
