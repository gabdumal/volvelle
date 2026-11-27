package com.gabdumal.volvelle.transport

import com.gabdumal.volvelle.transport.games.GameService

/** All client-to-sidecar RPC methods exposed by this process. */
interface VolvelleService :
    PingService,
    GameService
