// Provider advisory gating: a notice shows only when the provider's update boundary
// falls inside (or before the end of) the displayed forecast window.
import fs from 'node:fs';

const html = fs.readFileSync(new URL('../index.html', import.meta.url), 'utf8');

function extract(name) {
  const start = html.indexOf(`function ${name}(`);
  if (start < 0) throw new Error(`missing function ${name}`);
  let i = html.indexOf('{', start);
  let depth = 0;
  for (let j = i; j < html.length; j++) {
    if (html[j] === '{') depth++;
    else if (html[j] === '}') { depth--; if (depth === 0) return html.slice(start, j + 1); }
  }
  throw new Error(`unbalanced ${name}`);
}

const src = ['providerBoundaryAffectsWindow', 'salinityProviderNotice', 'waveProviderNotice'].map(extract).join('\n');

function build(liveSalinity, liveWave) {
  return new Function('liveSalinityProviderStatus', 'liveWaveProviderStatus', `${src}
  return {providerBoundaryAffectsWindow, salinityProviderNotice, waveProviderNotice};`)(liveSalinity, liveWave);
}

const beach = (last) => ({ days: [{ date: '2027-01-02' }, { date: last }] });
const WINDOW_END = '2027-01-08';
const bd = beach(WINDOW_END);

let pass = 0;
function check(label, actual, expected) {
  if (actual !== expected) throw new Error(`${label}: got ${JSON.stringify(actual)}, expected ${JSON.stringify(expected)}`);
  pass++;
}

const sal = (boundary, state = 'updating') => ({ state, affected_after_utc: boundary, checked_at: '2027-01-02T00:00:00+02:00' });
const SAL_TEXT = 'מליחות:';
const WAVE_TEXT = 'Copernicus בעדכון';

// 1. boundary after the displayed window: no notice, even though the provider is updating
let ui = build(sal('2027-01-10T00:00:00.000Z'), sal('2027-01-10T00:00:00.000Z'));
check('salinity hidden when boundary after window', ui.salinityProviderNotice(bd), '');
check('wave hidden when boundary after window', ui.waveProviderNotice(bd), '');

// 2. boundary inside the window: notice shown
ui = build(sal('2027-01-05T00:00:00.000Z'), sal('2027-01-05T00:00:00.000Z'));
check('salinity shown when boundary inside window', ui.salinityProviderNotice(bd).includes(SAL_TEXT), true);
check('wave shown when boundary inside window', ui.waveProviderNotice(bd).includes(WAVE_TEXT), true);

// 3. boundary exactly on the last displayed day: notice shown
ui = build(sal(`${WINDOW_END}T00:00:00.000Z`), sal(`${WINDOW_END}T00:00:00.000Z`));
check('salinity shown when boundary equals last day', ui.salinityProviderNotice(bd).includes(SAL_TEXT), true);
check('wave shown when boundary equals last day', ui.waveProviderNotice(bd).includes(WAVE_TEXT), true);

// 4. missing boundary keeps the notice
ui = build(sal(null), sal(null));
check('salinity shown when boundary missing', ui.salinityProviderNotice(bd).includes(SAL_TEXT), true);
check('wave shown when boundary missing', ui.waveProviderNotice(bd).includes(WAVE_TEXT), true);

// 5. unreadable boundary keeps the notice
ui = build(sal('not-a-date'), sal('not-a-date'));
check('salinity shown when boundary unreadable', ui.salinityProviderNotice(bd).includes(SAL_TEXT), true);
check('wave shown when boundary unreadable', ui.waveProviderNotice(bd).includes(WAVE_TEXT), true);

// 6. unknown window keeps the notice
ui = build(sal('2027-01-10T00:00:00.000Z'), sal('2027-01-10T00:00:00.000Z'));
check('salinity shown when window unknown', ui.salinityProviderNotice({}).includes(SAL_TEXT), true);
check('wave shown when window unknown', ui.waveProviderNotice({}).includes(WAVE_TEXT), true);

// 7. current state hides both
ui = build(sal('2027-01-05T00:00:00.000Z', 'not_updating'), sal('2027-01-05T00:00:00.000Z', 'not_updating'));
check('salinity hidden when current', ui.salinityProviderNotice(bd), '');
check('wave hidden when current', ui.waveProviderNotice(bd), '');

// 8. wave notice prefers the newer live status over the frozen snapshot
const frozen = { checked_at: '2027-01-01T00:00:00+02:00', state: 'updating', affected_after_utc: '2027-01-05T00:00:00.000Z' };
const withFrozen = { days: bd.days, wave_provenance: { copernicus_provider_status: frozen } };
ui = build(null, { checked_at: '2027-01-02T00:00:00+02:00', state: 'updating', affected_after_utc: '2027-01-10T00:00:00.000Z' });
check('wave uses newer live status and hides', ui.waveProviderNotice(withFrozen), '');

// 9. wave falls back to the frozen snapshot when no live status exists
ui = build(null, null);
check('wave falls back to frozen snapshot', ui.waveProviderNotice(withFrozen).includes(WAVE_TEXT), true);

// 10. salinity has no frozen fallback: no live status means no notice
ui = build(null, null);
check('salinity silent without live status', ui.salinityProviderNotice(bd), '');

console.log(`PASS ${pass} provider-notice window cases`);
