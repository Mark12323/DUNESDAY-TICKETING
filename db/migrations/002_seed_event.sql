-- DUNESDAY — Friday 18 December 2026, Genesis Deluxe Cinemas, Port Harcourt.
-- Capacities and prices live here (and can be changed by a new migration).

insert into screenings (id, title, short_title, capacity, sort_order) values
  ('dune', 'Dune: Part Three',    'Dune', 206, 1),
  ('doom', 'Avengers: Doomsday',  'Doom', 206, 2);

insert into products (id, name, tagline, price_kobo, sort_order) values
  ('double', 'Dune & Doom', 'The double feature — both films, one pass', 3000000, 1),
  ('dune',   'Dune',        'Single film',                               2000000, 2),
  ('doom',   'Doom',        'Single film',                               2000000, 3);

insert into product_screenings (product_id, screening_id) values
  ('double', 'dune'),
  ('double', 'doom'),
  ('dune',   'dune'),
  ('doom',   'doom');

-- Pre-create every seat-slot. The capacity trigger refuses anything beyond 206.
insert into seats (screening_id, label)
select 'dune', 'DUNE-' || lpad(n::text, 3, '0') from generate_series(1, 206) n;

insert into seats (screening_id, label)
select 'doom', 'DOOM-' || lpad(n::text, 3, '0') from generate_series(1, 206) n;
