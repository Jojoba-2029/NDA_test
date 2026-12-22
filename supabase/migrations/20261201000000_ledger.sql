create schema nda;
revoke all on schema nda from public;
set search_path = nda, pg_catalog;

create table products (
  id int primary key, name text unique not null
);
create table accounts (
  id int primary key, marketplace text unique not null
);
create table listings (
  id int primary key, product_id int not null references products,
  account_id int not null references accounts, external_sku text not null,
  unique (account_id, external_sku), unique (product_id, account_id)
);
create domain quantity as integer check (value between 1 and 100000);
create domain kopecks as bigint check (value between 0 and 1000000000);

create table receipts (
  id int generated always as identity primary key,
  product_id int not null references products, received_on date not null,
  qty quantity not null, unit_cost_kop kopecks not null
);
create table sales (
  id int generated always as identity primary key,
  listing_id int not null references listings, sold_on date not null,
  qty quantity not null, unit_price_kop kopecks not null
);
create table sale_expenses (
  sale_id int references sales, kind text check (kind in ('commission','logistics','ads')),
  amount_kop kopecks not null, primary key (sale_id, kind)
);
create table fifo_allocations (
  sale_id int references sales, receipt_id int references receipts,
  qty quantity not null, primary key (sale_id, receipt_id)
);
create index on sales(sold_on, listing_id);
create index on receipts(product_id, received_on, id);
create index on fifo_allocations(receipt_id);

-- Give every received and sold unit an ordinal within its product.
-- The overlap of two half-open ordinal ranges is the quantity taken from that lot.
create function rebuild_fifo(p_product int) returns void
language plpgsql set search_path = pg_catalog, nda, pg_temp as $$
declare shortage record;
begin
  delete from fifo_allocations f using receipts r
    where r.id = f.receipt_id and r.product_id = p_product;

  with batches as (
    select *, sum(qty) over (order by received_on, id) as last_unit
    from receipts where product_id = p_product
  ), orders as (
    select s.*, sum(qty) over (order by sold_on, s.id) as last_unit
    from sales s join listings l on l.id = s.listing_id where l.product_id = p_product
  )
  insert into fifo_allocations
  select s.id, r.id, least(r.last_unit, s.last_unit) -
                    greatest(r.last_unit-r.qty, s.last_unit-s.qty)
  from orders s join batches r on r.received_on <= s.sold_on
    and r.last_unit > s.last_unit-s.qty and s.last_unit > r.last_unit-r.qty;

  select s.sold_on, p.name, s.qty - coalesce(sum(f.qty),0) as missing into shortage
  from sales s join listings l on l.id = s.listing_id join products p on p.id = l.product_id
  left join fifo_allocations f on s.id = f.sale_id
  where l.product_id = p_product group by s.id,p.name
  having s.qty <> coalesce(sum(f.qty),0) order by s.sold_on, s.id limit 1;
  if found then
    raise exception '% · % — не хватает % шт.', shortage.name,
      to_char(shortage.sold_on,'DD.MM.YYYY'), shortage.missing;
  end if;
end $$;

insert into products values (1,'Товар А'), (2,'Товар Б');
insert into accounts values (1,'Ozon'), (2,'WB');
insert into listings values (1,1,1,'OZ-A'),(2,1,2,'WB-A'),(3,2,1,'OZ-B'),(4,2,2,'WB-B');
insert into receipts(product_id,received_on,qty,unit_cost_kop) values
  (1,'2026-12-01',1,80000),(1,'2026-12-03',3,100000),(2,'2026-12-04',5,60000);
insert into sales(listing_id,sold_on,qty,unit_price_kop) values
  (1,'2026-12-05',2,150000),(2,'2026-12-06',1,150000),(3,'2026-12-07',2,120000);
insert into sale_expenses values
  (1,'commission',30000),(1,'logistics',10000),(1,'ads',15000),
  (2,'commission',15000),(2,'logistics',5000),(2,'ads',10000),
  (3,'commission',24000),(3,'logistics',12000),(3,'ads',8000);
select rebuild_fifo(id) from products;

-- Aggregate lots and fees separately to prevent row multiplication.
create function report(p_start date, p_end date) returns jsonb
language plpgsql stable set search_path = pg_catalog, nda, pg_temp as $$
begin
  if p_start is null or p_end is null or p_start > p_end then
    raise exception 'Проверьте границы периода';
  end if;
  -- The stock balance also depends on sales before the reporting period.
  if exists (
    select from sales s join listings l on l.id=s.listing_id
    left join fifo_allocations f on f.sale_id=s.id
    left join receipts r on r.id=f.receipt_id
    where s.sold_on <= p_end
    group by s.id
    having coalesce(sum(f.qty),0) <> s.qty
       or bool_or(r.product_id <> l.product_id or r.received_on > s.sold_on)
  ) or exists (
    select from fifo_allocations f join receipts r on r.id=f.receipt_id
    join sales s on s.id=f.sale_id where s.sold_on <= p_end
    group by r.id having sum(f.qty) > r.qty
  ) or exists (
    select from sales s left join sale_expenses e on e.sale_id=s.id
    where s.sold_on between p_start and p_end
    group by s.id having count(e.kind) <> 3
  ) then
    raise exception 'Нарушена целостность списаний или расходов. Проверьте операции.';
  end if;
  return (with costs as (
    select sale_id, sum(f.qty*r.unit_cost_kop) as cost,
      jsonb_agg(jsonb_build_object('id',r.id,'date',r.received_on,'qty',f.qty,'price',r.unit_cost_kop)
        order by r.received_on,r.id) as lots
    from fifo_allocations f join receipts r on r.id = f.receipt_id
    group by sale_id
  ), fees as (
    select sale_id, sum(amount_kop) as expenses,
      sum(case when kind='commission' then amount_kop else 0 end) as commission,
      sum(case when kind='logistics' then amount_kop else 0 end) as logistics,
      sum(case when kind='ads' then amount_kop else 0 end) as ads
    from sale_expenses group by sale_id
  ), lines as (
    select s.id, s.sold_on as date, p.name as product, a.marketplace as market,
      s.qty, s.unit_price_kop as price, s.qty*s.unit_price_kop as revenue,
      c.cost, c.lots, e.commission, e.logistics, e.ads, e.expenses,
      s.qty*s.unit_price_kop - c.cost - e.expenses as profit
    from sales s join listings l on l.id = s.listing_id
    join accounts a on a.id = l.account_id join products p on p.id = l.product_id
    join costs c on c.sale_id = s.id join fees e on e.sale_id = s.id
    where s.sold_on between p_start and p_end
  ), stock as (
    select r.id,r.received_on as date,p.name as product,r.qty,r.unit_cost_kop as price,
           r.qty - coalesce(sum(f.qty) filter (where s.sold_on <= p_end),0) as remaining
    from receipts r join products p on p.id=r.product_id
    left join fifo_allocations f on f.receipt_id=r.id
    left join sales s on s.id=f.sale_id
    where r.received_on <= p_end group by r.id,p.name
  )
  select jsonb_build_object(
    'products',(select jsonb_agg(name order by id) from products),
    'receipts',coalesce((select jsonb_agg(stock order by date,id) from stock),'[]'),
    'sales',coalesce(jsonb_agg(lines order by date,id),'[]'),
    'totals',jsonb_build_object('qty',coalesce(sum(qty),0),'revenue',coalesce(sum(revenue),0),
      'cost',coalesce(sum(cost),0),'expenses',coalesce(sum(expenses),0),'profit',coalesce(sum(profit),0)))
  from lines);
end
$$;
create table operation_requests (id uuid primary key, payload jsonb not null);
create function add_operation(op jsonb) returns void
language plpgsql set search_path = pg_catalog, nda, pg_temp as $$
declare
  product int;
  listing int;
  sale int;
  day date := (op->>'date')::date;
  units quantity := (op->>'qty')::int;
  price kopecks := (op->>'price')::bigint;
  request_id uuid := (op->>'requestId')::uuid;
begin
  if request_id is null or octet_length(op::text) > 4096 then
    raise exception 'Некорректный запрос операции';
  end if;
  insert into operation_requests values (request_id, op) on conflict do nothing;
  if not found then
    if exists (select from operation_requests where id=request_id and payload=op) then
      return;
    end if;
    raise exception 'Идентификатор запроса уже использован для другой операции';
  end if;
  if day is null or day not between '1900-01-01' and '9999-12-31'
     or (op->>'date') is distinct from to_char(day, 'YYYY-MM-DD')
     or units is null or price is null then
    raise exception 'Проверьте дату, количество и цену';
  end if;
  -- Serialize writes to one product while its allocations are being replaced.
  select id into product from products where name = op->>'product' for update;
  if not found then raise exception 'Выберите товар'; end if;
  if op->>'kind' = 'receipt' then
    insert into receipts(product_id,received_on,qty,unit_cost_kop)
      values (product,day,units,price);
  elsif op->>'kind' = 'sale' then
    select l.id into listing from listings l join accounts a on a.id=l.account_id
      where l.product_id=product and a.marketplace=op->>'market';
    if not found then raise exception 'Выберите площадку'; end if;
    insert into sales(listing_id,sold_on,qty,unit_price_kop)
      values (listing,day,units,price) returning id into sale;
    insert into sale_expenses values
      (sale,'commission',(op->>'commission')::bigint),
      (sale,'logistics',(op->>'logistics')::bigint),
      (sale,'ads',(op->>'ads')::bigint);
  else
    raise exception 'Выберите тип операции';
  end if;
  perform rebuild_fifo(product);
  -- Keep amounts and totals exact when transported as JSON numbers.
  if (select sum(qty*unit_cost_kop) from receipts where product_id=product) > 1000000000000000
    or (select sum(qty*unit_price_kop) from sales s join listings l on l.id=s.listing_id
        where l.product_id=product) > 1000000000000000
    or (select sum(amount_kop) from sale_expenses e join sales s on s.id=e.sale_id
        join listings l on l.id=s.listing_id where l.product_id=product) > 1000000000000000 then
    raise exception 'Превышен лимит суммы для тестового отчёта';
  end if;
exception
  when check_violation or not_null_violation or data_exception then
    raise exception 'Проверьте дату, количество и суммы операции';
end $$;
reset search_path;
