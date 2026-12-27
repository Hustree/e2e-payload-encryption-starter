package com.example.model;

/** Request body: a compact JWE. Freshness data travels inside its protected header. */
public class EncryptedPayload {

    private String jwe;

    public String getJwe() {
        return jwe;
    }

    public void setJwe(String jwe) {
        this.jwe = jwe;
    }
}
