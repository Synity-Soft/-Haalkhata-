"""
Haalkhata Dhaka City Pilot — Geographic Zones & Market Taxonomy
===============================================================

Keeps two orthogonal business dimensions strictly separated:
1. Geographic Pilot Zone (WHERE the shop is located inside Dhaka City): DHA-01 .. DHA-08.
   Note: These are Haalkhata's initial product-level pilot zones, not official administrative boundaries.
2. Market Area Type (WHAT kind of customer/market environment the shop serves):
   The 9 synthetic benchmark area_type classifications from DataSets/area_profiles.csv.
"""

from typing import Dict, List, Optional, Tuple


DHAKA_PILOT_ZONES: List[Dict[str, object]] = [
    {
        "zone_id": "DHA-01",
        "zone_name": "Central Dhaka",
        "zone_name_bn": "মধ্য ঢাকা",
        "included_areas": ["Dhanmondi", "Kalabagan", "New Market"],
    },
    {
        "zone_id": "DHA-02",
        "zone_name": "North Dhaka",
        "zone_name_bn": "উত্তর ঢাকা",
        "included_areas": ["Uttara", "Airport", "Khilkhet"],
    },
    {
        "zone_id": "DHA-03",
        "zone_name": "Gulshan Zone",
        "zone_name_bn": "গুলশান জোন",
        "included_areas": ["Gulshan", "Banani", "Baridhara"],
    },
    {
        "zone_id": "DHA-04",
        "zone_name": "Mirpur Zone",
        "zone_name_bn": "মিরপুর জোন",
        "included_areas": ["Mirpur 1–14", "Pallabi"],
    },
    {
        "zone_id": "DHA-05",
        "zone_name": "Old Dhaka",
        "zone_name_bn": "পুরান ঢাকা",
        "included_areas": ["Chawkbazar", "Lalbagh", "Bangshal"],
    },
    {
        "zone_id": "DHA-06",
        "zone_name": "Mohammadpur Zone",
        "zone_name_bn": "মোহাম্মদপুর জোন",
        "included_areas": ["Mohammadpur", "Adabor"],
    },
    {
        "zone_id": "DHA-07",
        "zone_name": "East Dhaka",
        "zone_name_bn": "পূর্ব ঢাকা",
        "included_areas": ["Badda", "Rampura", "Aftabnagar"],
    },
    {
        "zone_id": "DHA-08",
        "zone_name": "South-East Dhaka",
        "zone_name_bn": "দক্ষিণ-পূর্ব ঢাকা",
        "included_areas": ["Jatrabari", "Demra", "Shyampur"],
    },
]

DHAKA_ZONE_BY_ID: Dict[str, Dict[str, object]] = {
    str(z["zone_id"]): z for z in DHAKA_PILOT_ZONES
}

BENCHMARK_AREA_TYPES: List[str] = [
    "Middle-income residential",
    "Lower-income / dense urban residential",
    "Garment / industrial worker areas",
    "Commercial / office areas",
    "Mixed-income urban neighbourhoods",
    "Premium / affluent residential",
    "University / student areas",
    "Semi-urban / small-town markets",
    "Rural-market or peri-urban areas",
]

VALID_BUSINESS_SIZES: List[str] = [
    "Micro",
    "Small",
    "Medium",
    "Large supermarket",
    "Premium supermarket",
]

VALID_SHOPKEEPER_TYPES = ("existing", "new")


def resolve_dhaka_zone(zone_id: Optional[str]) -> Tuple[Optional[str], Optional[str]]:
    """
    Validate and resolve a canonical Dhaka Pilot Zone ID (DHA-01 .. DHA-08).
    Returns (zone_id, zone_name) or (None, None) when omitted.
    Raises ValueError on unknown non-empty zone_id.
    """
    if zone_id is None or not str(zone_id).strip():
        return None, None
    clean_id = str(zone_id).strip().upper()
    zone = DHAKA_ZONE_BY_ID.get(clean_id)
    if not zone:
        valid = ", ".join(DHAKA_ZONE_BY_ID.keys())
        raise ValueError(f"Unknown Dhaka pilot zone_id '{zone_id}'. Expected one of: {valid}.")
    return clean_id, str(zone["zone_name"])


def normalize_area_type(area_type: Optional[str]) -> str:
    """
    Validate benchmark area_type against the 9 canonical segments (or legacy 'mixed').
    """
    if area_type is None or not str(area_type).strip():
        return "Mixed-income urban neighbourhoods"
    clean = str(area_type).strip()
    if clean == "mixed":
        return "mixed"
    for canonical in BENCHMARK_AREA_TYPES:
        if clean.lower() == canonical.lower():
            return canonical
    valid = ", ".join(BENCHMARK_AREA_TYPES)
    raise ValueError(f"Invalid area_type '{area_type}'. Expected one of: {valid}.")


def normalize_business_size(business_size: Optional[str]) -> Optional[str]:
    """Validate business_size against supported shop scales."""
    if business_size is None or not str(business_size).strip():
        return None
    clean = str(business_size).strip()
    for canonical in VALID_BUSINESS_SIZES:
        if clean.lower() == canonical.lower():
            return canonical
    valid = ", ".join(VALID_BUSINESS_SIZES)
    raise ValueError(f"Invalid business_size '{business_size}'. Expected one of: {valid}.")
