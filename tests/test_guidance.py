"""Offline maneuver tests using a synthetic campus path."""

from math import cos, radians, sin

import networkx as nx
import pytest

from backend.guidance import EdgeGeometry, RoutePath, steps


def path_route(angle=90, length=30, names=(None, None)):
    graph = nx.MultiGraph()
    graph.add_node(0, y=39, x=-77)
    graph.add_node(1, y=39 + length / 111320, x=-77)
    graph.add_node(
        2,
        y=graph.nodes[1]["y"] + 30 * cos(radians(angle)) / 111320,
        x=-77 + 30 * sin(radians(angle)) / (111320 * cos(radians(39))),
    )
    graph.add_edge(0, 1, length=length, name=names[0])
    graph.add_edge(1, 2, length=30, name=names[1])
    coords = {n: [d["y"], d["x"]] for n, d in graph.nodes(data=True)}
    edges = {
        (u, v): EdgeGeometry(
            length=data["length"], points=[coords[u], coords[v]], name=data["name"]
        )
        for u, v, data in graph.edges(data=True)
    }
    return RoutePath(nodes=[0, 1, 2], points=list(coords.values()), edges=edges, coords=coords)


@pytest.mark.parametrize(
    ("angle", "expected"),
    [
        (24, None),
        (26, "Bear right"),
        (59, "Bear right"),
        (61, "Turn right"),
        (119, "Turn right"),
        (121, "Sharp right"),
        (-26, "Bear left"),
        (-90, "Turn left"),
        (-130, "Sharp left"),
    ],
)
def test_angle_categories(angle, expected):
    maneuvers = steps(path_route(angle))[1:-1]
    assert [s["instruction"] for s in maneuvers] == ([expected] if expected else [])


def test_same_street_bends_merge_and_names_are_speech_safe():
    result = steps(path_route(90, names=("Campus_Drive", "Campus_Drive")))
    assert len(result) == 2
    assert result[0]["instruction"] == "Continue on Campus Drive"
    assert result[-1]["distance_m"] == 60


def test_short_jitter_drops_but_real_turn_is_retained():
    assert len(steps(path_route(30, length=5))) == 2
    assert steps(path_route(130, length=5))[1]["instruction"] == "Sharp right"


def test_steps_carry_the_instruction_as_data_for_other_languages():
    result = steps(path_route(-90, names=("Regents_Drive", "Campus_Drive")))
    assert [s["instruction"] for s in result] == [
        "Continue on Regents Drive",
        "Turn left onto Campus Drive",
        "You have arrived",
    ]
    first, turn, arrive = result
    assert (first["maneuver"], first["street"]) == ("continue", "Regents Drive")
    assert (turn["maneuver"], turn["strength"], turn["side"], turn["street"]) == (
        "turn",
        "turn",
        "left",
        "Campus Drive",
    )
    assert arrive["maneuver"] == "arrive"
