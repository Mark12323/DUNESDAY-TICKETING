-- Add the Avengers Doomsday Exclusive Lite ticket.
insert into products (id, name, tagline, price_kobo, sort_order)
values (
  'doomsday_lite',
  'Avengers Doomsday Exclusive Lite',
  'Lite plan for Avengers Doomsday',
  1300000,
  4
);

insert into product_screenings (product_id, screening_id)
values ('doomsday_lite', 'doom');
