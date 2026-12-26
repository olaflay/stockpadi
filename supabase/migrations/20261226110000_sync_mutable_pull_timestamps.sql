-- Mutable records must be pulled by their last change, not only by creation.
-- Existing cursors remain compatible because legacy rows start at created_at.

alter table public.categories
  add column if not exists updated_at timestamptz;
update public.categories set updated_at = created_at where updated_at is null;
alter table public.categories
  alter column updated_at set default now(),
  alter column updated_at set not null;

alter table public.sales
  add column if not exists updated_at timestamptz;
update public.sales set updated_at = created_at where updated_at is null;
alter table public.sales
  alter column updated_at set default now(),
  alter column updated_at set not null;

alter table public.expenses
  add column if not exists updated_at timestamptz;
update public.expenses set updated_at = created_at where updated_at is null;
alter table public.expenses
  alter column updated_at set default now(),
  alter column updated_at set not null;

create index if not exists categories_business_updated_idx
  on public.categories (business_id, updated_at, id);
create index if not exists sales_business_updated_idx
  on public.sales (business_id, updated_at, id);
create index if not exists expenses_business_updated_idx
  on public.expenses (business_id, updated_at, id);

drop trigger if exists categories_set_updated_at on public.categories;
create trigger categories_set_updated_at before update on public.categories
  for each row execute function public.set_updated_at();

drop trigger if exists sales_set_updated_at on public.sales;
create trigger sales_set_updated_at before update on public.sales
  for each row execute function public.set_updated_at();

drop trigger if exists expenses_set_updated_at on public.expenses;
create trigger expenses_set_updated_at before update on public.expenses
  for each row execute function public.set_updated_at();
