-- Report categories at launch (decision D33, draft for editorial to confirm). INSERT IGNORE keeps it idempotent and
-- never overwrites names editors may change later.
INSERT IGNORE INTO `report_categories` (`id`, `slug`, `name`, `group_key`, `sort_order`) VALUES
  (UUID(), 'violence-intimidation', 'Violence or intimidation', 'election', 0),
  (UUID(), 'vote-buying', 'Vote buying', 'election', 1),
  (UUID(), 'polling-unit-problems', 'Polling unit problems (late materials, missing officials)', 'election', 2),
  (UUID(), 'result-tampering', 'Result tampering', 'election', 3),
  (UUID(), 'bvas-accreditation', 'BVAS or accreditation problems', 'election', 4),
  (UUID(), 'traffic-transport', 'Traffic and transport', 'community', 10),
  (UUID(), 'public-safety', 'Public safety', 'community', 11),
  (UUID(), 'infrastructure', 'Roads, power, water and other infrastructure', 'community', 12),
  (UUID(), 'other', 'Something else', 'community', 13);
