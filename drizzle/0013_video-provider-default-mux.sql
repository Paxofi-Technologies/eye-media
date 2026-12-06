-- New videos default to Mux (YouTube playback was removed). Changes only the column default: no rows are touched.
ALTER TABLE `videos` ALTER COLUMN `provider` SET DEFAULT 'mux';
