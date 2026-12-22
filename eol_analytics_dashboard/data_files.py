# Python Standard Libraries
import logging

logger = logging.getLogger(__name__)

_CACHE = {}

def load_data_file(key, parse):
    """
    Parsed content from the most recently uploaded DataFile with ``key``, or None if there is none
    or if reading fails. ``parse`` receives the text from the file. It is only parsed again
    when a new file is uploaded for that key.
    """
    try:
        from .models import DataFile
        latest = DataFile.objects.filter(key=key).order_by('-uploaded_at').first()
    except Exception as e:
        logger.exception("Error looking up DataFile %s: %s", key, str(e))
        return None

    if latest is None:
        return None

    cached = _CACHE.get(key)
    if cached and cached[0] == latest.pk:
        return cached[1]

    try:
        with latest.file.open('rb') as f:
            data = parse(f.read().decode('utf-8-sig'))
    except Exception as e:
        logger.exception("Error reading DataFile %s (%s): %s", key, latest.file.name, str(e))
        return None

    _CACHE[key] = (latest.pk, data)
    logger.info("DataFile %s loading from %s", key, latest.file.name)
    return data
