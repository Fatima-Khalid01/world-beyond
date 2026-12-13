# The World Beyond

A first-person browser game with eight chambers that teach how Gno differs from Go.
Each solved chamber is checked and recorded by a Gno realm.

## Play
Serve the `docs` folder (`python3 -m http.server -d docs 8000`) and open http://localhost:8000.
Enter your public g1 address, walk to a gate, press E and solve the puzzle.
With `REALM` empty in `docs/config.js` the game runs in practice mode.

## How the chain part works
- Puzzle numbers are derived from your address.
- `Solve(chamber, answer)` accepts only direct wallet calls, in order, once each.
- `Render("")` shows totals; `Render("<g1 address>")` shows a passport.

## Deploy (testnet first, then mainnet with the same key)
1. In `realm/gnomod.toml`, replace YOUR_G1_ADDRESS. In `realm/`, run `gno test .`
2. Deploy:

       gnokey maketx addpkg -pkgpath "gno.land/r/<g1>/worldbeyond" -pkgdir ./realm \
         -gas-fee 1000000ugnot -gas-wanted 20000000 \
         -chainid onyx-1 -remote https://rpc.onyx.testnets.gno.land:443 <keyname>

3. Set `REALM`, `RPC` and `WEB` in `docs/config.js`, then host `docs` (GitHub Pages or Vercel).

Mainnet: chain id `gnoland-1`, RPC `https://rpc.gno.land:443`. Package paths are permanent.
Check current fees and gas in the deploy guide before sending.

## Limits
Answers can be computed by a script, so the passport is a learning record, not a proof of skill.
