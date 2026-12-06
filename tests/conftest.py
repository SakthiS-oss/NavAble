"""The complete pytest suite must run without network or OSM downloads."""

import ipaddress
import socket

import pytest

_connect = socket.socket.connect
_connect_ex = socket.socket.connect_ex


def _is_loopback(address):
    # On Windows, asyncio builds its event loop's self-pipe with socket.socketpair(),
    # which falls back to a TCP connection on 127.0.0.1. Loopback stays local.
    host = address[0] if isinstance(address, tuple) else None
    try:
        return host is not None and ipaddress.ip_address(host).is_loopback
    except ValueError:
        return False


@pytest.fixture(autouse=True)
def no_network(monkeypatch):
    def blocked(*args, **kwargs):
        raise AssertionError("Network access is forbidden in offline tests")

    def connect(sock, address):
        if not _is_loopback(address):
            blocked()
        return _connect(sock, address)

    def connect_ex(sock, address):
        if not _is_loopback(address):
            blocked()
        return _connect_ex(sock, address)

    monkeypatch.setattr(socket.socket, "connect", connect)
    monkeypatch.setattr(socket.socket, "connect_ex", connect_ex)
    monkeypatch.setattr(socket, "getaddrinfo", blocked)
    monkeypatch.setattr("osmnx.graph_from_point", blocked)
