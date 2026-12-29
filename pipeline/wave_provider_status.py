"""Capture catalogue metadata used by the normal Copernicus request. No extra requests."""
import logging
import re

DATASET = 'cmems_mod_med_wav_anfc_4.2km_PT1H-i'
SOURCE_URL = 'https://data.marine.copernicus.eu/product/MEDSEA_ANALYSISFORECAST_WAV_006_017/description'
SALINITY_DATASET = 'cmems_mod_med_phy-sal_anfc_4.2km-2D_PT1H-m'
SALINITY_SOURCE_URL = 'https://data.marine.copernicus.eu/product/MEDSEA_ANALYSISFORECAST_PHY_006_013/description'
PATTERN = re.compile(r'Data after ([0-9T:.+Z-]+) may not be up to date')


def warning_boundary(message, dataset=DATASET):
    if dataset not in message or 'currently being updated' not in message:
        return None
    match = PATTERN.search(message)
    return match.group(1) if match else None


class ProviderStatusCapture(logging.Handler):
    """Shared capture for any Copernicus dataset: logger warning plus catalogue metadata."""

    def __init__(self, dataset_id, source_url):
        super().__init__()
        self.dataset_id = dataset_id
        self.source_url = source_url
        self.boundary = None
        self.observed = False
        self.updated_at = None

    def observe_dataset(self, dataset):
        if dataset is None or dataset.dataset_id != self.dataset_id:
            return
        part = dataset.get_version(None).get_part(None)
        self.boundary = part.arco_updating_start_date
        self.updated_at = part.arco_updated_date
        self.observed = True

    def emit(self, record):
        boundary = warning_boundary(record.getMessage(), self.dataset_id)
        if boundary:
            self.boundary = boundary

    def status(self, checked_at, previous=None):
        if not self.observed and not self.boundary and previous:
            return previous
        return {
            'state': 'updating' if self.boundary else ('not_updating' if self.observed else 'unknown'),
            'checked_at': checked_at,
            'affected_after_utc': self.boundary,
            'provider_arco_updated_at': self.updated_at,
            'source_url': self.source_url,
            'evidence': 'provider catalogue metadata used by normal open_dataset' if self.observed else 'provider warning captured from normal open_dataset',
            'meaning': 'Provider update status, not proof of wrong values or a new model run; retrieval time is not model initialization time.',
        }


class WaveStatusCapture(ProviderStatusCapture):
    def __init__(self):
        super().__init__(DATASET, SOURCE_URL)


class SalinityStatusCapture(ProviderStatusCapture):
    def __init__(self):
        super().__init__(SALINITY_DATASET, SALINITY_SOURCE_URL)
