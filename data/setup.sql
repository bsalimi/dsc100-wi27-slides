CREATE TEMP TABLE actor_s AS SELECT actor_id AS id, first_name, last_name FROM actor WHERE actor_id IN (7, 11);
CREATE TEMP TABLE customer_s AS SELECT customer_id AS id, first_name, last_name FROM customer WHERE customer_id IN (2, 114);
CREATE TEMP TABLE f1_cats AS SELECT name FROM film_category JOIN category USING (category_id) WHERE film_id = 1;
CREATE TEMP TABLE f9_cats AS SELECT name FROM film_category JOIN category USING (category_id) WHERE film_id = 9;
CREATE TEMP TABLE actor_cat AS
SELECT DISTINCT fa.actor_id,
       fc.category_id
FROM film_actor fa
  JOIN film_category fc
    ON fc.film_id = fa.film_id;
