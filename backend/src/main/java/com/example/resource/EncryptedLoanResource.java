package com.example.resource;

import com.example.crypto.HybridEncryptionService;
import com.example.model.EncryptedPayload;
import com.example.model.LoanApplication;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.nimbusds.jose.jwk.RSAKey;
import jakarta.inject.Inject;
import jakarta.ws.rs.*;
import jakarta.ws.rs.core.Context;
import jakarta.ws.rs.core.HttpHeaders;
import jakarta.ws.rs.core.MediaType;
import jakarta.ws.rs.core.Response;
import org.jboss.logging.Logger;

import java.time.Instant;
import java.util.HashMap;
import java.util.Map;
import java.util.UUID;

@Path("/api/encrypted")
@Produces(MediaType.APPLICATION_JSON)
@Consumes(MediaType.APPLICATION_JSON)
public class EncryptedLoanResource {
    
    private static final Logger LOG = Logger.getLogger(EncryptedLoanResource.class);
    
    @Inject
    HybridEncryptionService hybridService;
    
    @Inject
    ObjectMapper objectMapper;
    
    @POST
    @Path("/loan")
    public Response submitEncryptedLoan(EncryptedPayload payload, @Context HttpHeaders headers) {
        // The response key is checked first, so nothing is processed that cannot be answered.
        RSAKey frontendKey;
        try {
            frontendKey = hybridService.parseFrontendKey(headers.getHeaderString("X-Frontend-Public-Key"));
        } catch (Exception e) {
            LOG.warnf("Rejected request: missing or unsupported frontend key (%s)", e.getClass().getSimpleName());
            return Response.status(Response.Status.BAD_REQUEST)
                    .entity(Map.of("status", "ERROR", "message", "Missing or unsupported X-Frontend-Public-Key"))
                    .build();
        }

        try {
            LoanApplication application = objectMapper.readValue(
                    hybridService.decryptRequest(payload.getJwe(), frontendKey), LoanApplication.class);

            application.setApplicationId("LOAN-" + UUID.randomUUID().toString().substring(0, 8).toUpperCase());
            application.setTimestamp(Instant.now());
            application.setStatus("RECEIVED");

            validateLoanApplication(application);

            LOG.infof("Processing loan application: %s", application.getApplicationId());

            Map<String, Object> response = new HashMap<>();
            response.put("status", "SUCCESS");
            response.put("message", "JWE encrypted loan application received and processed");
            response.put("applicationId", application.getApplicationId());
            response.put("processedData", application);
            response.put("encryptionMethod", "JWE (AES-256-GCM + RSA-OAEP-256)");
            response.put("responseEncrypted", true);

            return encrypted(Response.Status.CREATED, response, frontendKey);
        } catch (BadRequestException e) {
            // Messages from validateLoanApplication are fixed strings, safe to return.
            return encrypted(Response.Status.BAD_REQUEST,
                    Map.of("status", "ERROR", "message", e.getMessage()), frontendKey);
        } catch (Exception e) {
            // Class name only: parser messages can quote the decrypted payload.
            LOG.warnf("Rejected encrypted request (%s)", e.getClass().getSimpleName());
            return encrypted(Response.Status.BAD_REQUEST,
                    Map.of("status", "ERROR", "message", "Request could not be processed"), frontendKey);
        }
    }

    private Response encrypted(Response.Status status, Map<String, ?> body, RSAKey frontendKey) {
        try {
            String jwe = hybridService.encryptResponse(objectMapper.writeValueAsString(body), frontendKey);
            return Response.status(status)
                    .entity(Map.of("jwe", jwe, "encrypted", true))
                    .build();
        } catch (Exception e) {
            LOG.error("Failed to encrypt response", e);
            return Response.serverError()
                    .entity(Map.of("status", "ERROR", "message", "Internal error"))
                    .build();
        }
    }

    @GET
    @Path("/health")
    public Response health() {
        Map<String, String> health = new HashMap<>();
        health.put("status", "UP");
        health.put("service", "Encrypted Loan Processing");
        health.put("timestamp", Instant.now().toString());
        
        return Response.ok(health)
                .build();
    }
    
    @OPTIONS
    @Path("{path:.*}")
    public Response options() {
        return Response.ok()
                .build();
    }
    
    private void validateLoanApplication(LoanApplication application) {
        if (application.getCustomerId() == null || application.getCustomerId().isEmpty()) {
            throw new BadRequestException("Customer ID is required");
        }
        
        // Jackson reads the string "NaN" as a number, and NaN passes every comparison below.
        if (application.getAmount() == null || !Double.isFinite(application.getAmount())
                || application.getAmount() <= 0) {
            throw new BadRequestException("Loan amount must be greater than 0");
        }
        
        if (application.getAmount() > 50000000) {
            throw new BadRequestException("Loan amount exceeds maximum limit of 50,000,000");
        }
    }
}