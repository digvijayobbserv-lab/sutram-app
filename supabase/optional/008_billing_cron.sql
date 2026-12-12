-- Optional, separate approval. Run only after pg_cron is enabled and worker checks pass.
begin;
select cron.schedule('sutram-draft-checks','*/15 * * * *','select app.billing_check();');
commit;
