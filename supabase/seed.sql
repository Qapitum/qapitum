-- Truthful initial seed rows for local development
insert into public.protocol_metrics (
  chain_id,
  environment_mode,
  total_vaults,
  total_managed_assets,
  cumulative_fees_assets,
  latest_indexed_block
)
values
  (31337, 'demo', 0, 0, 0, 0),
  (46630, 'testnet', 0, 0, 0, 0),
  (4663, 'mainnet-read-only', 0, 0, 0, 0)
on conflict (chain_id, environment_mode) do nothing;
