from datetime import UTC, datetime, timedelta

import pytest
from shapely.geometry import LineString

from backend import routing
from backend.graph import edge_cost, route
from backend.profiles import report_confidences, routing_cost, segment_speed
from tests.test_personalized_routing import A, B, campus_graph, profile

NOW = datetime(2026, 12, 5, 12, tzinfo=UTC)


def report(**changes):
    return {
        "id": "one",
        "lat": A[0],
        "lon": (A[1] + B[1]) / 2,
        "hazard_type": "construction",
        "severity": 3,
        "reported_at": NOW.isoformat(),
        "source": "app",
        **changes,
    }


def test_soft_cost_and_half_lives():
    assert routing_cost(3, 4, 0.6) == pytest.approx(288)
    fresh = report_confidences([report()], NOW)[0]
    aged = report_confidences(
        [report(reported_at=(NOW - timedelta(days=14)).isoformat())], NOW
    )[0]
    assert fresh["confidence"] == 0.6
    assert aged["confidence"] == 0.3
    stairs = report_confidences(
        [
            report(
                hazard_type="stairs", reported_at=(NOW - timedelta(days=90)).isoformat()
            )
        ],
        NOW,
    )[0]
    assert stairs["confidence"] == 0.3


def test_only_independent_trusted_recent_nearby_reports_corroborate():
    first = report(reporter_id="a", reporter_verified=True)
    second = report(id="two", reporter_id="b", reporter_verified=True)
    assert report_confidences([first, second], NOW)[0]["confidence"] == 0.8
    same = {**second, "reporter_id": "a"}
    assert report_confidences([first, same], NOW)[0]["confidence"] == 0.6
    for changed in [
        {"reporter_verified": False},
        {"lat": A[0] + 0.01},
        {"reported_at": (NOW - timedelta(days=31)).isoformat()},
    ]:
        assert (
            report_confidences([first, {**second, **changed}], NOW)[0]["confidence"]
            == 0.6
        )
    assert (
        report_confidences([report(), report(id="anonymous")], NOW)[0]["confirmations"]
        == 0
    )
    assert report_confidences([report(reported_at=None)], NOW)[0]["age_unknown"]


def test_hard_exclusions_never_soften_with_low_confidence():
    assert edge_cost(
        {
            "length": 1,
            "hazards": [
                report(hazard_type="stairs", confidence=0, wheelchair_passable=True)
            ],
        },
        {"multipliers": {"stairs": "block"}},
    ) == float("inf")
    g = campus_graph(stairs=True)
    g.remove_node(3)
    result = routing.plan(g, A, B, profile(stairs="block"), grade_data={})
    assert result["profile_route"]["blocked"]
    assert result["profile_route"]["points"] == []
    assert result["steps"] == []
    assert result["fallback_route"]["blocked"]
    assert result["fallback_route"]["points"]
    assert result["fallback_route"]["steps"] == []
    # Legacy callers also receive an explicit blocked reference when no permitted path exists.
    legacy = route(g, A, B, {"speed": 1, "multipliers": {"stairs": "block"}}, [])
    assert legacy["blocked"]


def test_legacy_removes_hard_edges_before_using_reference_fallback():
    g = campus_graph(stairs=True)
    result = route(g, A, B, {"speed": 1, "multipliers": {"stairs": "block"}}, [])
    assert not result["blocked"]
    assert 3 in result["_nodes"]


@pytest.mark.parametrize("surface", ["grass", "gravel", "dirt", "sett", "cobblestone"])
def test_mapped_surfaces_apply_without_community_reports(surface):
    g = campus_graph()
    g[1][2][0]["surface"] = surface
    result = routing.plan(g, A, B, profile(rough_surface="block"), grade_data={})
    assert result["profile_route"]["length_m"] > 200
    assert any(
        h.get("implicit") and h["hazard_type"] == "rough_surface"
        for h in result["walking"]["hazards"]
    )
    assert result["hazards"] == []


def test_signed_mapped_incline_uses_established_way_orientation():
    g = campus_graph()
    data = g[1][2][0]
    data.update(
        incline="8%", reversed=False, geometry=LineString([(A[1], A[0]), (B[1], B[0])])
    )
    uphill = routing.plan(g, A, B, profile(max_uphill_pct=3), grade_data={})
    downhill = routing.plan(g, B, A, profile(max_uphill_pct=3), grade_data={})
    assert uphill["profile_route"]["length_m"] > 200
    assert downhill["profile_route"]["length_m"] < 100
    assert any(
        segment["status"] == "mapped_incline"
        for segment in downhill["profile_route"]["terrain_profile"]
    )


def test_uphill_speed_changes_eta_and_downhill_does_not_increase_base_speed():
    p = profile()
    grade = {"max_uphill_pct": 8, "max_downhill_pct": 0, "net_grade_pct": 8}
    assert segment_speed(p, grade) < p["speed"]
    assert segment_speed(p, grade, True) == p["speed"]
    assert segment_speed(p, None) == p["speed"]


def test_report_confidence_recomputed_across_hourly_cache_boundary(monkeypatch):
    g = campus_graph()
    r = report(reported_at=(NOW - timedelta(days=14)).isoformat())
    monkeypatch.setattr(
        routing, "report_confidences", lambda items: report_confidences(items, NOW)
    )
    before = routing.plan(g, A, B, profile(), [r], grade_data={})
    monkeypatch.setattr(
        routing,
        "report_confidences",
        lambda items: report_confidences(items, NOW + timedelta(days=14)),
    )
    after = routing.plan(g, A, B, profile(), [r], grade_data={})
    assert after["hazards"][0]["confidence"] < before["hazards"][0]["confidence"]
    assert after["data_revision"] != before["data_revision"]


def test_duplicate_observations_do_not_multiply_penalty():
    from backend.profiles import soft_hazard_cost

    first = report(confidence=0.6)
    duplicate = report(id="two", confidence=0.6)
    assert soft_hazard_cost(
        [first, duplicate], {"construction": 4}
    ) == soft_hazard_cost([first], {"construction": 4})
    separate = {**duplicate, "lat": A[0] + 0.01}
    assert soft_hazard_cost(
        [first, separate], {"construction": 4}
    ) == 2 * soft_hazard_cost([first], {"construction": 4})
