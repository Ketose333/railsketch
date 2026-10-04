"""Classify OSM route relations and named railway ways into ledger line ids.

Pure functions only (no GIS dependencies) so CI can test them without the PBF.
"""

from rail_line_ledger import match_rules

SERVICE_ROUTES = {"train", "subway", "light_rail", "monorail", "tram"}


def railway_way_name(tags) -> str | None:
    """Use the original way name, falling back only to its Korean name."""
    return tags.get("name") or tags.get("name:ko")


def _as_list(value) -> list[str]:
    if value is None:
        return []
    return [value] if isinstance(value, str) else list(value)


def _relation_matches(tags, rule: dict) -> bool:
    name = tags.get("name") or ""
    refs = _as_list(rule.get("ref"))
    if refs and (tags.get("ref") or "") not in refs:
        return False
    if not any(name.startswith(prefix) for prefix in rule["prefixes"]):
        return False
    required = _as_list(rule.get("require_name"))
    if required and not any(word in name for word in required):
        return False
    excluded = _as_list(rule.get("exclude_name"))
    return not any(word in name for word in excluded)


def classify(tags, rules: dict | None = None) -> str | None:
    """Return the ledger line id for a passenger-service route relation, or None.

    Infrastructure relations (`route=railway`) and unknown services are ignored,
    so an OSM relation never invents a line that is not in the official ledger.
    """
    if tags.get("route") not in SERVICE_ROUTES:
        return None
    rules = match_rules() if rules is None else rules
    hits = [line_id for line_id, rule in rules.items() if rule["method"] == "route_relation" and _relation_matches(tags, rule)]
    if len(hits) > 1:
        raise ValueError(f"Ambiguous route relation {tags.get('name')!r}: {hits}")
    return hits[0] if hits else None


def facility_lines(way_name: str | None, way_ref: str | None = None, rules: dict | None = None) -> list[str]:
    """Ledger facilities whose OSM way name and optional ref match exactly."""
    if not way_name:
        return []
    rules = match_rules() if rules is None else rules
    return [line_id for line_id, rule in rules.items()
            if rule["method"] == "way_name" and way_name in rule["names"]
            and ("ref" not in rule or way_ref == rule["ref"])]
