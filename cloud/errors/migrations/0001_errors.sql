-- Counts, and nothing else: how often a place in Margin's code went wrong on a day, in which Margin on which macOS. Nobody
-- is in here: no address, no hour, and nothing that says which reports came from the same Mac (docs/ERROR-REPORTS.md).
CREATE TABLE errors (
  day TEXT NOT NULL,                        -- when it came in: 2027-01-05
  margin TEXT NOT NULL,                     -- the version it happened in
  macos TEXT NOT NULL,
  kind TEXT NOT NULL,                       -- warn, card, script or crash
  place TEXT NOT NULL,                      -- HostEngine.swift:2121; a crash's places with a space between them
  times INTEGER NOT NULL,                   -- how often it happened
  reports INTEGER NOT NULL,                 -- in how many reports
  PRIMARY KEY (day, margin, macos, kind, place)
) WITHOUT ROWID;
