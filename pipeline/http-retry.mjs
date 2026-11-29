import {setTimeout as delay} from 'node:timers/promises';

// Only bounded enums enter diagnostic logs, never error messages, URLs or query values.
function safeDiagnostic(value, allowed) {
  return allowed.includes(value) ? value : 'unknown';
}

// One transport retry per request, never repeat a successful response or HTTP error.
export async function fetchJsonWithRetry(url, label, {
  fetchImpl = globalThis.fetch, sleep = delay, timeoutMs = 30000
} = {}) {
  for (let attempt = 0; attempt < 2; attempt++) {
    let response;
    const started = Date.now();
    try {
      response = await fetchImpl(url, {signal: AbortSignal.timeout(timeoutMs)});
    } catch (error) {
      const source = safeDiagnostic(label, ['marine', 'forecast', 'ecmwf_wam', 'ncep_gfswave025']);
      const name = safeDiagnostic(error?.name, ['TypeError', 'TimeoutError', 'AbortError']);
      const code = safeDiagnostic(error?.cause?.code, ['UND_ERR_CONNECT_TIMEOUT', 'UND_ERR_HEADERS_TIMEOUT', 'UND_ERR_BODY_TIMEOUT', 'ECONNRESET', 'ECONNREFUSED', 'ETIMEDOUT', 'ENETUNREACH', 'EAI_AGAIN', 'ENOTFOUND', 'CERT_HAS_EXPIRED', 'UNABLE_TO_VERIFY_LEAF_SIGNATURE']);
      console.error(`transport source=${source} attempt=${attempt + 1} elapsed_ms=${Math.max(0, Date.now() - started)} error=${name} cause=${code}`);
      if (attempt === 1 || !['TypeError', 'TimeoutError', 'AbortError'].includes(error.name)) throw error;
      console.error(`${source}: transport failure, retrying once in 2 seconds`);
      await sleep(2000);
      continue;
    }
    if (!response.ok) throw new Error(`${label}: HTTP ${response.status}`);
    return response.json();
  }
}
