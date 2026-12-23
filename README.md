# Nokamute #

Nokamute is a hive AI focused on speed.

## Features ##

The single executable can:

* Run a [Universal Hive
Protocol](https://github.com/jonthysell/Mzinga/wiki/UniversalHiveProtocol)
engine (`nokamute uhp`)
* Debug and play against a human on the command line (`nokamute cli`)
* Play against another UHP engine (`nokamute play path/to/myengine ai`)
* Run a UHP testsuite against an engine (`nokamute uhp-debug path/to/myengine`)

For a graphical interface to play against nokamute, you can use [MzingaViewer](https://github.com/jonthysell/Mzinga/wiki/MzingaViewer) and under Viewer Options, set the Engine to your nokamute executable.

## Build ##

Nokamute is written in [Ultra](https://github.com/leostera/ultralang), and uses things that no release has yet. On Linux, `.github/install-ultra.sh` builds the commit it names and says what to put in `PATH` and `ULTRA_LIB_PATH`:

```sh
sh .github/install-ultra.sh               # once
ultra test hive search uhp cli            # run the tests
ultra build cli/main.ultra -o nokamute    # the native executable; -o must not exist yet
sh wasm/build.sh                          # the web package, in wasm/pkg; faster with wasm-opt
bun test ./wasm/test                      # and its tests
```

On macOS 15 the v0.83.0 compiler crashes. Either take `ultrac` from the `pure-ultra-macos-arm64` artifact of an upstream CI run, or run the script on Linux (Docker will do) and cross-compile `examples/ultrac` and `examples/ultra` from the source it fetched, with `ultrac build --native --target macos-arm64`. Both need that source's `lib/` as `ULTRA_LIB_PATH`.

## Layout ##

* `hive/`: the rules. Board, legal turns, notation.
* `search/`: evaluation, transposition table, and the search on one thread or many.
* `uhp/`: the UHP server, and a client for other engines.
* `cli/`: the executable.
* `wasm/`: the engine as a WebAssembly module with a small JavaScript wrapper around `uhp(command)`.

## Design ##

The original motivation for this project was to explore the space of boardless state representations to find an efficient one. After several iterations it has much faster move generation than any other hive AI, mostly due to:

* Using a compiled language, and avoiding allocations and complex types like hashmaps in the inner loop.
* A game state representation with a 32x32 flat array of bytes that wraps across 3 axes. Each byte has color, bug and bug number (just for generating notation), with stack heights beside it. Stacked bugs are stored in a small cache off of the main grid.
* Linear [algorithm](https://en.wikipedia.org/wiki/Biconnected_component#Pseudocode) to find all pinned bugs.

The search is iterative deepening alpha-beta with a transposition table and a handful of classic 20th century optimizations. With several threads, each one runs the same search and they share the table, which takes no locks.

The rules are checked against a deliberately simple second implementation in random games, and a model of how threads read and write a slot of the table is checked in every interleaving.

The evaluation function is simplistic, uses a lot of arbitary constants, and is an area in need of more development.

## Name ##

From toki pona: "many legs" or ambiguously "many branches".
