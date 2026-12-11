import { T } from '@start9labs/start-sdk'
import { rm } from 'fs/promises'
import { storeJson } from './fileModels/store.json'
import { i18n } from './i18n'
import { sdk } from './sdk'

// Host ids (the `sdk.MultiHost.of` groups) — distinct from the interface ids
// exported on them. Used for `sdk.host.getOwn`/`get` lookups.
export const rpcHostId = 'rpc'
export const peerHostId = 'peer'
export const zmqHostId = 'zmq'
export const i2pConsoleHostId = 'i2p-console'

/**
 * The whitelisted p2p listener, for services on the LXC bridge. Bound without
 * an exported interface, so it is reachable only over the bridge — a dependent
 * resolves it with `sdk.host.getBridgeAddress({ hostId: peerLocalHostId,
 * internalPort: peerPortLocal })`.
 *
 * A dependent that fetches blocks over p2p (electrs, NBXplorer) must use this
 * host rather than `peerHostId`: the latter maps onto the plain `bind`, where
 * it lands with no permissions alongside public inbound peers.
 */
export const peerLocalHostId = 'peer-local'

// Interface ids (the exported service interfaces on the hosts above).
export const rpcInterfaceId = 'rpc'
export const peerInterfaceId = 'peer'
export const zmqBlockInterfaceId = 'zmq-block'
export const zmqTxInterfaceId = 'zmq-tx'

export const zmqPortBlock = 28332
export const zmqPortTransaction = 28333

// PORTS ARE THIS PACKAGE'S CONTRACT WITH DEPENDENTS. Do not "correct" them to
// mainnet's 8332/8333.
//
// They are bitcoind's regtest defaults, inherited from when this package ran a
// private chain. Two reasons they stay: `electrs-pruned` and `mempool-pruned`
// import `rpcPort`, `peerPortLocal` and the host ids from this file, so moving
// them breaks any installed dependent until it is rebuilt; and this package
// exists to run beside the official `bitcoind` package on one server, where
// 8332/8333 are already taken.
//
// Unlike the official package, the external and internal p2p ports are the same
// number. That package binds 58333 inside and prefers 8333 outside because 8333
// is the canonical port a peer dials. Nothing dials 18444 by convention, so
// splitting them would only add a number to keep track of.

/** Host-side port the public `peer` binding prefers. */
export const peerPortExternal = 18444
/** Container port bitcoind plain-binds (`bind`); the `peer` binding maps here. */
export const peerPortInternal = 18444
/** Container port bitcoind whitelists (`whitebind`); the `peer-local` binding maps here. */
export const peerPortLocal = 18445

export const rpcPort = 18443
export const rpcPortPruned = 58443

export const rpcbind = `0.0.0.0:${rpcPort}`
export const rpcbindPruned = `127.0.0.1:${rpcPortPruned}`

export const rpcallowip = '0.0.0.0/0'
export const rpcallowipPruned = '127.0.0.1/32'

/**
 * bitcoind's data directory inside the container.
 *
 * `/data`, not the official package's `/root/.bitcoin`, because this image runs
 * bitcoind as an unprivileged user rather than as root. The volume is the same
 * either way and its on-disk layout is identical, so this is a mountpoint
 * choice rather than a data one: a dependent reading the cookie out of a
 * read-only mount of this volume sees `.cookie` at the mount root regardless.
 */
export const rootDir = '/data'
export const rpccookiefile = '.cookie'

/**
 * What this node publishes for dependents, matching Start9's Bitcoin Core from
 * 31.2:4 so a dependent reads either node the same way: a `public` volume
 * holding a copy of the cookie and of the prune setting. A dependent that
 * mounts it read-only sees the cookie and nothing else of bitcoind's data
 * directory, its wallets included.
 *
 * bitcoind's own `.cookie` in `main` stays where it was, and so does every
 * dependent still mounting `main` to read it.
 */
export const rpcVolumeId = 'public'
export const rpcCookieName = '.cookie'
/** bitcoind's `prune` setting, `0` when unpruned. */
export const rpcPruneName = 'prune'

/**
 * The height at which BLAKE2b activates on mainnet, compiled into `CMainParams`.
 * Not settable: `-testactivationheight` is read only by `CRegTestParams`.
 *
 * The two mainnet chains part earlier than this, at 961632, where BIP110
 * activated. 961640 is where the proof of work changes. The headline that block
 * committed to is compiled in as well, so nothing here configures it.
 */
export const mainnetActivationHeight = 961640

export const i2pSamPort = 7656
export const i2pUiPort = 7070
export const i2pControlPort = 7650
export const i2pSocksPort = 4447

export const i2PSamAddress = `127.0.0.1:${i2pSamPort}`

export const bitcoinMounts = sdk.Mounts.of().mountVolume({
  volume: sdk.volumes.main,
  subpath: null,
  mountpoint: rootDir,
  readonly: false,
})

/**
 * Removes one of bitcoind's secondary index directories under indexes/.
 * Knots 29 calls the coinstats one `coinstats` (src/index/coinstatsindex.cpp);
 * `coinstatsindex` is the 30+ spelling, and deleting that here failed ENOENT.
 * `force` so an index that was never built is not an error.
 */
export async function deleteIndex(
  effects: T.Effects,
  index: 'blockfilter' | 'coinstats' | 'txindex',
) {
  await sdk.SubContainer.withTemp(
    effects,
    { imageId: 'bitcoind' },
    bitcoinMounts,
    `delete-${index}`,
    async (subc) => {
      await rm(`${subc.rootfs}${rootDir}/indexes/${index}`, {
        recursive: true,
        force: true,
      })
    },
  )
}

export type GetNetworkInfo = {
  networkactive: boolean
  connections: number
  connections_in: number
  connections_out: number
}

export type GetBlockchainInfo = {
  chain: string
  blocks: number
  headers: number
  bestblockhash: string
  // Both optional since 29.4.2.knots20260508 (#420): the node reports
  // difficulty_blake2b for header-v2 blocks, which is every block on this chain,
  // and omits difficulty entirely. Nothing here reads either, but a required
  // field that is never present is a lie the next reader would believe.
  difficulty?: number
  difficulty_blake2b?: number
  mediantime: number
  verificationprogress: number
  initialblockdownload: boolean
  chainwork: string
  size_on_disk: number
  pruned: boolean
  pruneheight?: number
  automatic_pruning?: boolean
  prune_target_size?: number
  softforks: Record<
    string,
    {
      type: string
      bip9?: {
        status: string
        bit?: number
        start_time: number
        timeout: number
        since: number
        statistics?: {
          period: number
          threshold: number
          elapsed: number
          count: number
          possible: boolean
        }
      }
      height?: number
      active: boolean
    }
  >
  warnings: string
}

export type ChainTip = {
  height: number
  hash: string
  branchlen: number
  status:
    | 'active'
    | 'invalid'
    | 'headers-only'
    | 'valid-headers'
    | 'valid-fork'
    | 'unknown'
}

/** RPC connection args shared by bitcoin-cli and shell-script wrappers.
 *  Pass `wallet` to scope a wallet RPC to a specific wallet — required once
 *  more than one wallet is loaded, or bitcoind fails with error -19. */
export function rpcArgs(opts: { prune: boolean; wallet?: string }): string[] {
  return [
    `-conf=${rootDir}/bitcoin.conf`,
    `-rpccookiefile=${rootDir}/.cookie`,
    `-rpcport=${opts.prune ? rpcPortPruned : rpcPort}`,
    ...(opts.wallet !== undefined ? [`-rpcwallet=${opts.wallet}`] : []),
  ]
}

/** Full bitcoin-cli command prefix for actions running in temp subcontainers. */
export function bitcoinCliArgs(opts: {
  prune: boolean
  wallet?: string
}): string[] {
  return ['bitcoin-cli', ...rpcArgs(opts)]
}

/** Historical hardcoded wallet name used by the Wallet-group Actions. */
export const defaultWalletName = 'coin'

/** Display label for a wallet name — bitcoind's default wallet is '' (empty). */
export function walletLabel(name: string): string {
  return name === '' ? i18n('(default wallet)') : name
}

/** The wallet the Wallet-group Actions are currently pointed at
 *  (set via the Select Wallet action, defaults to `coin`).
 *  Pass `effects` to subscribe reactively (metadata builders); omit it for a
 *  one-shot read (execution functions). */
export async function getSelectedWallet(effects?: T.Effects): Promise<string> {
  const store = effects
    ? await storeJson.read().const(effects)
    : await storeJson.read().once()
  return store?.selectedWallet ?? defaultWalletName
}

/** True if `name` is safe to embed in a filesystem path under the datadir.
 *  Notably rejects the default wallet '' (its wallet dir IS the datadir root)
 *  and anything containing path separators. */
export function isPathSafeWalletName(name: string): boolean {
  return (
    name.length > 0 &&
    name !== '.' &&
    name !== '..' &&
    !name.includes('/') &&
    !name.includes('\\')
  )
}

/** Make sure the selected wallet is loaded before issuing wallet RPCs.
 *  For the historical default wallet `coin` this preserves the old behavior
 *  of creating it if it doesn't exist yet. For any other wallet we only
 *  attempt a load — "already loaded" errors are ignored via non-failing exec. */
export async function ensureWalletLoaded(
  subc: { exec: (cmd: string[]) => Promise<unknown> },
  opts: { prune: boolean; wallet: string },
): Promise<void> {
  if (opts.wallet === defaultWalletName) {
    await subc.exec([
      'bitcoin-cli',
      ...rpcArgs({ prune: opts.prune }),
      'createwallet',
      defaultWalletName,
    ])
  }
  await subc.exec([
    'bitcoin-cli',
    ...rpcArgs({ prune: opts.prune }),
    'loadwallet',
    opts.wallet,
  ])
}

/** Absolute on-disk path of a wallet's directory. Mirrors bitcoind's
 *  GetWalletDir(): wallets live under `<datadir>/wallets/` when that directory
 *  exists, otherwise directly in the datadir. Callers must pre-validate `wallet`
 *  with isPathSafeWalletName before deleting the returned path. */
export async function resolveWalletDir(
  subc: { exec: (cmd: string[]) => Promise<{ exitCode: number | null }> },
  wallet: string,
): Promise<string> {
  const walletsRoot = `${rootDir}/wallets`
  const hasWalletsRoot =
    (await subc.exec(['test', '-d', walletsRoot])).exitCode === 0
  return `${hasWalletsRoot ? walletsRoot : rootDir}/${wallet}`
}

export const zmqBundle = {
  zmqpubrawblock: `tcp://0.0.0.0:${zmqPortBlock}`,
  zmqpubhashblock: `tcp://0.0.0.0:${zmqPortBlock}`,
  zmqpubrawtx: `tcp://0.0.0.0:${zmqPortTransaction}`,
  zmqpubhashtx: `tcp://0.0.0.0:${zmqPortTransaction}`,
  zmqpubsequence: `tcp://0.0.0.0:${zmqPortTransaction}`,
}
