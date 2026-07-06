ALTER TABLE usage_log ADD COLUMN backend TEXT DEFAULT 'chat';
ALTER TABLE usage_log ADD COLUMN agent_id TEXT;
ALTER TABLE usage_log ADD COLUMN run_id TEXT;
