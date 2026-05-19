import config from '../config/index.js';
import logger from '../utils/logger.js';

/**
 * Token Manager
 * ═════════════
 * Manages PRAL Bearer token lifecycle.
 * In production, tokens are issued via the IRIS 2.0 portal
 * and must be refreshed when they expire.
 */

class TokenManager {
  #token;
  #expiresAt;

  constructor() {
    this.#token = config.fbr.token;
    this.#expiresAt = null; // PRAL tokens don't have standard expiry; managed externally
  }

  /**
   * Returns the current Bearer token string.
   * Format: "Bearer [PRAL_Security_Token]"
   */
  getAuthorizationHeader() {
    if (!this.#token) {
      throw new Error('PRAL security token is not configured. Check .env file.');
    }
    return `Bearer ${this.#token}`;
  }

  /**
   * Updates the token (e.g., after IRIS 2.0 renewal).
   * @param {string} newToken - The new PRAL security token
   */
  updateToken(newToken) {
    if (!newToken || typeof newToken !== 'string' || newToken.trim().length === 0) {
      throw new Error('Invalid token provided');
    }
    this.#token = newToken.trim();
    logger.info('PRAL security token updated successfully');
  }

  /**
   * Returns the base URL for the current environment.
   */
  getBaseUrl() {
    return config.fbr.baseUrl;
  }

  /**
   * Returns common headers for all FBR API requests.
   */
  getHeaders() {
    return {
      'Authorization': this.getAuthorizationHeader(),
      'Content-Type': 'application/json',
      'Accept': 'application/json',
    };
  }
}

// Singleton
const tokenManager = new TokenManager();
export default tokenManager;
