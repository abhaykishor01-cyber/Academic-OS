-- Run 001.sql first. Private single-owner backend uses a privileged database connection.
create extension if not exists vector;
create table if not exists embeddings(doc text,n integer,embedding vector(1024),primary key(doc,n),foreign key(doc,n) references pages(doc,n) on delete cascade);
do $$ declare t text; begin
foreach t in array array['owner','sessions','courses','documents','pages','entries','sources','jobs','embeddings'] loop
execute format('alter table public.%I enable row level security',t);
execute format('revoke all on public.%I from anon,authenticated',t);
end loop;
end $$;
insert into storage.buckets(id,name,public) values ('academic','academic',false) on conflict do nothing;
