-- Copy a reviewed, single legacy ledger without altering its backup.
INSERT OR IGNORE INTO trial_state(owner,data,revision)
SELECT 'workspace:inventory',data,0 FROM trial_state
WHERE owner <> 'workspace:inventory'
AND (SELECT count(*) FROM trial_state WHERE owner <> 'workspace:inventory') = 1;
