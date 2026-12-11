import { setupManifest } from '@start9labs/start-sdk'
import { long, short } from './i18n'

export const manifest = setupManifest({
  // Deliberately NOT `bitcoind`: that is the official Bitcoin Knots package, and
  // both must be installable at once. The id is effectively immutable (the
  // registry indexes by (id, version, sighash) and there is no rename path), so
  // the chain was kept out of it and carried in the title instead.
  // That decision paid off: this package has run regtest, then testnet4, then
  // mainnet, and now mainnet alone. The title followed each time; the id could
  // not have.
  id: 'knots-blake2b',
  title: 'Bitcoin Knots (BLAKE2b) Companion',
  license: 'MIT',
  packageRepo: 'https://github.com/paulscode/knots-blake2b-startos',
  upstreamRepo: 'https://github.com/bitcoinknots/bitcoin',
  marketingUrl: 'https://bitcoinknots.org/',
  donationUrl: null,
  description: { short, long },
  // StartOS 0.4.0.2, not the SDK's default, so the registry hides releases from
  // older servers. Every release from 2026-10-11 on targets 0.4.0.2.
  // `public` carries copies of the RPC cookie and the prune setting for
  // dependents, the same volume Start9's Bitcoin Core publishes from 31.2:4.
  // It is never mounted in bitcoind and is not backed up. See main.ts.
  volumes: ['main', 'i2pd', 'public'],
  images: {
    // Named `bitcoind` rather than `knots`, matching the official package, because
    // nineteen call sites across the actions reference it by that id.
    bitcoind: {
      source: {
        dockerBuild: {
          dockerfile: 'Dockerfile',
          workdir: '.',
          // No buildArgs on purpose. The pin belongs in exactly one place, and
          // that place is the Dockerfile's ARG default. Setting it here as well
          // silently overrode it: the Dockerfile was moved to fee27ccfe9 and this
          // was left on 95ecbc35e5, so every StartOS build kept fetching the
          // commit the rebase had orphaned. One source of truth, and this is
          // not it.
          //
          // This is also why the image is built from source rather than from a
          // signed release tarball the way the official Knots package does.
          // There is no published release for a BLAKE2b tag, so there is no
          // artifact and no detached signature to check against a signer quorum.
          // See README.md; it is a real reduction in assurance and is stated
          // there rather than glossed.
        },
      },
      arch: ['x86_64', 'aarch64'],
    },
    // Serves the blocks a pruned node has dropped, by fetching them from peers
    // and checking each against this node. Started only when pruning is on; see
    // main.ts.
    //
    // OUR BUILD, not `ghcr.io/start9labs/btc-rpc-proxy`, and this is the one
    // image substitution that is load-bearing rather than cosmetic. The stock image
    // still cannot parse a 164-byte BLAKE2b header at v0.8.2, and it parses the block for any
    // request it intercepts, not only one it had to fetch from peers. So every
    // verbose `getblock` and every intercepted `getrawtransaction` above block
    // 961640 returned "IO error: failed to fill whole buffer", on blocks this
    // node still had. Verbosity 0 was unaffected, which is why indexing worked
    // and this looked like it only mattered later.
    //
    // Carries PR #33, the BLAKE2b header support, which Start9 declined for scope
    // on 2026-12-06: one proxy fork per chain, and this is the BLAKE2b one.
    //
    // This image is upstream v0.8.5 (which took #33's chain-agnostic half as #38)
    // plus the BLAKE2b header support, plus our single-flight peer fetch
    // (a fetch runs once per block, as its own task, so a client that hangs up
    // no longer discards it). v0.8.3 refuses a fetched block with a repeated
    // transaction (CVE-2012-2459) and v0.8.4 hardens rpcauth. v0.8.2 is
    // upstream's JSON-RPC 2.0 and batch-order fixes. We also advertise NODE_BLAKE2B to peers when this node does:
    // Knots 29.4.3 silently ignores a peer without it for any block past the
    // split, so v0.8.2-blake2b.1 could not fetch a single pruned post-split block.
    //
    // PR #34 landed in upstream v0.8.1. #34 was two upstream defects rather
    // than anything BLAKE2b-specific, and either one stopped a pruned node's
    // dependents dead:
    //
    //   - The witness check rejected any block whose coinbase commits to
    //     witnesses the block does not carry. Blocks mined during SegWit
    //     signalling have exactly that shape and are valid; mainnet 434499 is
    //     the first. Every peer returns the same bytes, so every peer "failed",
    //     and an indexer could never pass that height.
    //   - The passthrough cookie was read once at startup. bitcoind writes a
    //     new one every time it starts, so from this node's next restart the
    //     proxy answered its dependents 401 forever.
    //
    // The Start9 image will not carry BLAKE2b support, so this stays on the fork.
    proxy: {
      source: {
        dockerTag: 'paulscode/btc-rpc-proxy:v0.8.5-blake2b.1',
      },
      arch: ['x86_64', 'aarch64'],
    },
    python: {
      source: {
        dockerTag: 'python:3.14.2-alpine',
      },
      arch: ['x86_64', 'aarch64'],
    },
    i2pd: {
      source: {
        dockerTag: 'purplei2p/i2pd:release-2.58.0',
      },
      arch: ['x86_64', 'aarch64'],
      emulateMissing: true,
    },
  },
})
