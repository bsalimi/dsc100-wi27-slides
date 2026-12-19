# SQL check

35 results match the master slides and are generated live; 5 differ; 0 fail to run; 27 blocks have no printed result.

- main/m-silent/1 (no result on slide) errors: relation "fct_orders" does not exist
- **main/c-sql2/1** rows differ (unordered): slide "87605" vs live "87560"
- **main/c-dbms/1** rows differ (unordered): slide "64" vs live "65"
- main/dm-graph/1 (no result on slide) errors: syntax error at or near "FOR"
- **main/c-key/1** expected error "duplicate key value violates unique constraint "film_pkey"
DETAIL:  Key (film_id)=(1) already exists.", got "duplicate key value violates unique constraint "film_pkey""
- **main/c-fk/1** expected error "insert or update on table "rental" violates foreign key constraint "rental_inventory_id_fkey"
DETAIL:  Key (inventory_id)=(999999) is not present in table "inventory".", got "insert or update on table "rental" violates foreign key constraint "rental_inventory_id_fkey""
- main/l2-sfw/1 (no result on slide) errors: syntax error at or near "["
- main/l2-insert/1 (no result on slide) errors: relation "film_review" does not exist
- main/l2-change/1 (no result on slide) errors: relation "film_review" does not exist
- main/l2-change/2 (no result on slide) errors: relation "film_review" does not exist
- main/l2-alter/1 (no result on slide) errors: relation "film_review" does not exist
- **main/l2-alter/2** expected error "relation "film_review" does not exist", got "table "film_review" does not exist"
