import React, { useState, useEffect } from 'react';
import axios from 'axios';
import { HybridEncryptionService } from '../services/hybridEncryptionService';
import './LoanApplicationForm.css';

const API_URL = import.meta.env.VITE_API_URL || 'http://localhost:8080';

interface LoanApplication {
  customerId: string;
  customerName: string;
  amount: number;
  loanType: string;
  term: number;
  purpose: string;
}

const LoanApplicationForm: React.FC = () => {
  const [formData, setFormData] = useState<LoanApplication>({
    customerId: '',
    customerName: '',
    amount: 0,
    loanType: 'PERSONAL',
    term: 12,
    purpose: ''
  });
  
  const [encryptedPayload, setEncryptedPayload] = useState<string>('');
  const [decryptedResponse, setDecryptedResponse] = useState<object | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string>('');
  const [success, setSuccess] = useState<string>('');
  const [keyStatus, setKeyStatus] = useState<string>('Initializing...');
  const [localPreview, setLocalPreview] = useState(false);
  
  useEffect(() => {
    const initKeys = async () => {
      try {
        await HybridEncryptionService.initializeKeys();
        setKeyStatus(`Ready - Key ID: ${HybridEncryptionService.getKeyId()}`);
      } catch {
        setKeyStatus('Failed to load keys - Backend not available');
        setError('Failed to initialize encryption keys. Please ensure the backend is running.');
      }
    };
    
    initKeys();
  }, []);
  
  const handleInputChange = (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement>) => {
    const { name, value } = e.target;
    setFormData(prev => ({
      ...prev,
      [name]: name === 'amount' || name === 'term' ? Number(value) : value
    }));
  };
  
  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setSuccess('');
    setDecryptedResponse(null);
    setLocalPreview(false);
    setLoading(true);
    
    try {
      if (!HybridEncryptionService.isInitialized()) {
        setError('Encryption keys not initialized. Please ensure the backend is running.');
        return;
      }

      const encryptedPayload = await HybridEncryptionService.encryptData(formData);
      setEncryptedPayload(encryptedPayload.jwe);

      // Get frontend public key for response encryption
      const frontendPublicKey = await HybridEncryptionService.getFrontendPublicKeyJWK();

      const response = await axios.post(`${API_URL}/api/encrypted/loan`, {
        jwe: encryptedPayload.jwe
      }, {
        headers: {
          'X-Frontend-Public-Key': JSON.stringify(frontendPublicKey)
        }
      });

      // A plaintext success response is not accepted
      if (!response.data.jwe) {
        throw new Error('Server response was not encrypted');
      }
      const responseData = await HybridEncryptionService.decryptResponse(response.data.jwe);

      setDecryptedResponse(responseData);
      setSuccess(`Loan application submitted successfully using ${responseData.encryptionMethod || 'Unknown encryption'}!`);
    } catch (err) {
      const data = axios.isAxiosError<{ encrypted?: boolean; jwe?: string; message?: string }>(err)
        ? err.response?.data
        : undefined;
      try {
        // Try to decrypt error response if it's encrypted
        if (data?.encrypted && data.jwe) {
          const decryptedError = await HybridEncryptionService.decryptResponse(data.jwe);
          setError(decryptedError.message || 'Failed to submit application');
        } else {
          setError(data?.message || 'Failed to submit application');
        }
      } catch {
        setError('Failed to submit application and decrypt error response');
      }
    } finally {
      setLoading(false);
    }
  };
  
  const handleTestEncryption = async () => {
    try {
      if (!HybridEncryptionService.isInitialized()) {
        setError('Encryption keys not initialized. Please ensure the backend is running.');
        return;
      }

      const encryptedPayload = await HybridEncryptionService.encryptData(formData);
      setError('');
      setSuccess('');
      setLocalPreview(true);
      setEncryptedPayload(encryptedPayload.jwe);
      setDecryptedResponse({
        ...formData,
        encryptionMethod: 'JWE (AES-256-GCM + RSA-OAEP-256)',
        note: 'Frontend encryption test - decryption requires backend'
      });
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    }
  };
  
  return (
    <main className="page">
      <h1>Encrypted loan application</h1>
      <p className="intro">
        A sample form that encrypts request and response bodies between this browser tab and the server.
        It is a reference to read and extend, and it does not replace HTTPS.
      </p>

      <p className="key-status" aria-live="polite">
        Encryption keys: <span>{keyStatus}</span>
      </p>

      <form onSubmit={handleSubmit}>
        <div className="form-group">
          <label htmlFor="customerId">Customer ID:</label>
          <input
            type="text"
            id="customerId"
            name="customerId"
            value={formData.customerId}
            onChange={handleInputChange}
            required
            placeholder="CUST-12345"
          />
        </div>
        
        <div className="form-group">
          <label htmlFor="customerName">Customer Name:</label>
          <input
            type="text"
            id="customerName"
            name="customerName"
            value={formData.customerName}
            onChange={handleInputChange}
            required
          />
        </div>
        
        <div className="form-group">
          <label htmlFor="amount">Loan Amount:</label>
          <input
            type="number"
            id="amount"
            name="amount"
            value={formData.amount}
            onChange={handleInputChange}
            required
            min="1000"
            max="50000000"
          />
        </div>
        
        <div className="form-group">
          <label htmlFor="loanType">Loan Type:</label>
          <select
            id="loanType"
            name="loanType"
            value={formData.loanType}
            onChange={handleInputChange}
            required
          >
            <option value="PERSONAL">Personal Loan</option>
            <option value="HOME">Home Loan</option>
            <option value="AUTO">Auto Loan</option>
            <option value="BUSINESS">Business Loan</option>
          </select>
        </div>
        
        <div className="form-group">
          <label htmlFor="term">Term (months):</label>
          <input
            type="number"
            id="term"
            name="term"
            value={formData.term}
            onChange={handleInputChange}
            required
            min="6"
            max="360"
          />
        </div>
        
        <div className="form-group">
          <label htmlFor="purpose">Purpose:</label>
          <textarea
            id="purpose"
            name="purpose"
            value={formData.purpose}
            onChange={handleInputChange}
            required
            rows={3}
          />
        </div>
        
        <div className="button-group">
          <button type="button" onClick={handleTestEncryption} className="btn-secondary">
            Test JWE Encryption
          </button>
          <button type="submit" disabled={loading} className="btn-primary">
            {loading ? 'Submitting...' : 'Submit JWE Encrypted Application'}
          </button>
        </div>
      </form>
      
      {/* The live regions stay in the page so that screen readers announce what is put in them. */}
      <div className="error-message" role="alert">{error}</div>
      <div className="success-message" role="status">{success}</div>

      <section className="exchange" aria-labelledby="exchange-title">
        <h2 id="exchange-title">What happens to the data</h2>

        <h3>What you typed</h3>
        <p>The form as it is now, as JSON. It is readable inside this tab.</p>
        <pre>{JSON.stringify(formData, null, 2)}</pre>

        <h3>What travels over the network</h3>
        <p>
          The request body, encrypted as a JWE (AES-256-GCM, with the key wrapped by RSA-OAEP-256).
          Headers stay readable, including the public key for the reply.
        </p>
        {encryptedPayload
          ? <pre>{encryptedPayload}</pre>
          : <p className="empty">Nothing yet. Test the encryption or submit the form.</p>}

        <h3>What came back after decryption</h3>
        <p>
          {localPreview
            ? 'Local preview only. Nothing was sent, so this is not a reply from the server.'
            : 'The server encrypts its reply to this tab, which decrypts it. The reply is not signed, so this does not prove who sent it.'}
        </p>
        {decryptedResponse
          ? <pre>{JSON.stringify(decryptedResponse, null, 2)}</pre>
          : <p className="empty">No reply to show.</p>}
      </section>
    </main>
  );
};

export default LoanApplicationForm;