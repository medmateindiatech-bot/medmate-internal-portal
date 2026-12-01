-- Netlify creates the site's database when a deploy carries a migration.
-- The app's tables are created by src/server/pg.ts on start (and existing Netlify Blobs records are imported once),
-- so this only marks the database as set up.
create table if not exists app_meta (key text primary key, value text not null);
insert into app_meta (key, value) values ('created_by', 'netlify migration 0001') on conflict (key) do nothing;
