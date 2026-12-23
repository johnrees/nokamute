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

Nokamute is written in [Blood](https://github.com/anomalyco/blood) (0.0.19), which also needs Clang (Apple's, or 20 and newer on Linux):

```sh
blood pkg fetch                                   # once, for the test library
blood test                                        # run the tests
blood build nokamute.main --lto thin -o nokamute  # the native executable
sh wasm/build.sh                                  # the web package, in wasm/pkg
```

The web package also needs `wasm-ld` (`brew install lld`), and uses `wasm-opt` if it's there.

## Layout ##

* `hive/`: the rules. Board, legal turns, notation.
* `search/`: evaluation, transposition table, and the search on one thread or many.
* `uhp/`: the UHP server, and a client for other engines.
* `cli/`: the executable.
* `wasm/`: the engine as a WebAssembly module with a small JavaScript wrapper around `uhp(command)`.

## Design ##

The original motivation for this project was to explore the space of boardless state representations to find an efficient one. After several iterations it has much faster move generation than any other hive AI, mostly due to:

* Using a compiled language, and avoiding allocations and complex types like hashmaps in the inner loop.
* A game state representation with a 32x32 flat array of bytes that wraps across 3 axes. Each byte has presense, color, height, bug, bug number (just for generating notation). Stacked bugs are stored in a small cache off of the main grid.
* Linear [algorithm](https://en.wikipedia.org/wiki/Biconnected_component#Pseudocode) to find all pinned bugs.

The search is iterative deepening alpha-beta with a transposition table and a handful of classic 20th century optimizations. With several threads, each one runs the same search and they share the table, which takes no locks.

The rules are checked against a deliberately simple second implementation in random games, and against every state of a small game. The table and the way threads stop each other are model checked.

The evaluation function is simplistic, uses a lot of arbitary constants, and is an area in need of more development.

## Name ##

From toki pona: "many legs" or ambiguously "many branches".
