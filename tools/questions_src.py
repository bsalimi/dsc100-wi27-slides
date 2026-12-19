# Source of data/questions.json: the in-class questions and exit tickets shown on their own slides.
# Edit here, then run: python3 tools/questions.py   (writes data/questions.json, inserts the slides, rebuilds the dashboard list)
# place: ('before' | 'after' | 'replace', master slide id). 'replace' puts the question slide in the master slide's place. answer: index into options (0 = A).
ESSAY = "What did you think of today's lecture? What worked for you, what was confusing, and what would help you most?"

Q = []
def q(lec, deck, qid, place, title, stem, options, answer, explain, context=None):
    Q.append(dict(id=f'{deck}/q-{qid}', lecture=lec, deck=deck, place=place[0], anchor=place[1], title=title,
                  stem=stem, options=options, answer=answer, explain=explain, context=context or []))

E = []
def exit_(lec, deck, anchor, items, place='after', title=None, essay=ESSAY):
    E.append(dict(id=f'{deck}/exit-l{lec}', lecture=lec, deck=deck, place=place, anchor=anchor,
                  title=title or f'Lecture {lec} in three questions', questions=items, essay=essay))
def multi(lec, deck, qid, place, title, items):
    # several questions on one slide, answered one at a time, with no comment box (an in-class activity, not an exit ticket)
    E.append(dict(id=f'{deck}/q-{qid}', lecture=lec, deck=deck, place=place[0], anchor=place[1], title=title,
                  questions=items, essay=None, exit=False))
def m(stem, options, answer, explain, context=None):
    return dict(stem=stem, options=options, answer=answer, explain=explain, context=context or [])

# ---------------- Lecture 1 ----------------
# Transcribed from the master slides (Dec 19 2026): each question slide replaces the master's static version.
q(1, 'main', 'm-check', ('replace', 'm-check'), 'Which check catches a wrong AI-written query?',
  'An AI agent writes a monthly revenue query. It runs without errors and returns a plausible total. Which check is most likely to catch a wrong number?',
  ['Run it again and check that it returns the same total.', "Check that the total is within 5% of last month's.",
   'Check its joins and filters against the schema and what revenue means.', 'Ask the AI how confident it is in the total.'], 2,
  "A rerun repeats the same logic, last month's total may share the error, and an AI's confidence isn't evidence. Only checking the SQL against the schema catches the last slide's missed refunds.")
APPS = ['Relational', 'Document', 'Key-value', 'Graph', 'Vector']
multi(1, 'main', 'dm-match', ('replace', 'dm-match'), 'Which kind of database fits each application?', [
  m('A social network that suggests "people you may know" from friends of friends.', APPS, 3,
    'Graph, for example Neo4j. "Friends of friends" follows connections two steps out, and a graph database stores those connections directly.'),
  m("A bank's accounts and payments, where every transfer and monthly statement must add up.", APPS, 0,
    'Relational, for example PostgreSQL. Business records in tables, with keys and constraints that keep every transfer and statement consistent.'),
  m("A help-desk chatbot that finds the articles closest in meaning to a customer's question.", APPS, 4,
    'Vector, for example Pinecone or pgvector. Each article is stored as a vector, and the search returns the vectors closest to the question\'s vector.'),
  m("A busy website's logins and carts, each fetched by its session id, millions of times a second.", APPS, 2,
    'Key-value, for example Redis. Every request looks up one value by its key, the session id, and nothing more.'),
  m("An online store's catalog: a TV has screen sizes, a shirt has sizes and colors, a book has authors.", APPS, 1,
    'Document, for example MongoDB. Each product is a document with its own fields, so a TV and a shirt need not share columns.'),
])
q(1, 'main', 'c-schema', ('after', 'c-schema'), 'Schema and instance, in programming terms',
  'In Python or Java terms, schema → instance is like:',
  ['class → its objects', 'object → its class', 'method → its variables'], 0,
  'The schema is like a class: it says what every row must look like. Each row is like one object of that class, and the instance is all the objects that exist right now. The analogy stops there: rows have no methods, and a table has no inheritance.')
KEYCTX = [{'sql': 'SELECT COUNT(*) AS films, COUNT(DISTINCT title) AS titles,\n       COUNT(DISTINCT rating) AS ratings FROM film;'},
          {'out': ' films | titles | ratings\n-------+--------+---------\n  1000 |   1000 |       5'}]
multi(1, 'main', 'c-iskey', ('replace', 'c-iskey'), 'Is a column with unique values a key?', [
  m('Is rating a key for the film table, given the counts below?', ['Yes', 'No'], 1,
    'rating: not a key. 1,000 films share only 5 ratings.', KEYCTX),
  m('Is title a key for the film table, given the counts below?', ['Yes', 'No'], 1,
    'title: not a key, even though all 1,000 titles differ today. The store can add a second film with an existing title, so title is not unique for every possible row.', KEYCTX),
])
q(1, 'main', 'q-fk', ('replace', 'q-fk'), 'Can we delete a row that others point to?',
  'Copy 2787 has been rented 12 times. The store tries to delete it from inventory. What does the DBMS do?',
  ['Deletes the copy; its 12 rentals stay as they are.', 'Deletes the copy and its 12 rentals.',
   'Rejects the delete: rentals still point to the copy.', 'Deletes the copy and empties inventory_id in those rentals.'], 2,
  "rental.inventory_id is a foreign key to inventory, so the DBMS won't leave rentals pointing to a copy that no longer exists. Pagila's key is declared to restrict deletes like this one.")
exit_(1, 'main', 'l1-exit', [
  m('"Every rental gets its own number." Which part of a data model is that?', ['structure', 'operations', 'constraints'], 2,
    'Constraints. A constraint limits what the data can be; "every rental gets its own number" is the rental key.'),
  m('All 1,000 film titles differ today. Is title a key for film?',
    ['Yes: every title is different.', 'No: a key must stay unique for every row the table could ever hold.',
     "Only if title is the table's first column."], 1,
    "No. A key must stay unique for every row the table could ever hold. Today's titles happen to differ, but the store could add a second film with an existing title."),
  m('rental.customer_id is a foreign key to customer. What does that guarantee?',
    ["Every rental's customer_id matches a real customer.", 'Every customer has rented at least one film.',
     'No customer rents the same film twice.'], 0,
    "Every rental's customer_id matches a real customer. A foreign key says the values must match a row in the other table; it says nothing about customers without rentals or repeat rentals."),
], place='replace', title='Exit ticket (one minute)', essay='What was clear today, what was confusing, and what would help?')

# ---------------- Lecture 2 ----------------
q(2, 'main', 'l2-impl', ('before', 'l2-impl'), 'How do you think a DBMS stores your data?',
  "A DBMS keeps your data on disk. How would you lay these three rows of film out on disk?",
  ['row by row', 'column by column', 'both are possible'], 2,
  'Both are possible, and real systems use each: a row store keeps each film\'s values together, a column store keeps each column\'s values together. The next slide shows both layouts.',
  [{'out': ' film_id | title            | rating\n---------+------------------+--------\n       1 | ACADEMY DINOSAUR | PG\n       2 | ACE GOLDFINGER   | G\n       3 | ADAPTATION HOLES | NC-17'}])
q(2, 'main', 'l2-andor-q', ('replace', 'l2-andor-q'), 'Mixing AND and OR: what does this query count?',
  'Which sentence says what this query counts?',
  ['Films rated G or PG that are longer than 180 minutes', 'All G films, plus the PG films longer than 180 minutes',
   'The G films longer than 180 minutes, plus all PG films', 'Films rated both G and PG that are longer than 180 minutes'], 1,
  "AND is applied before OR, so the query reads: G, or (PG and longer than 180 minutes). That is 178 G films plus 4 long PG films: 182. The meaning in the first option needs parentheses: next slide.",
  [{'sql': "SELECT COUNT(*)\nFROM film\nWHERE rating = 'G' OR rating = 'PG'\n  AND length > 180;"}])
q(2, 'main', 'l2-orderby-q', ('replace', 'l2-orderby-q'), 'WHERE, ORDER BY and LIMIT together: what comes back?',
  'What does this query return?',
  ['The 3 shortest films overall, then only the G ones among them', 'The 3 shortest G films',
   'Any 3 G films, then sorted by length', 'The 3 longest G films'], 1,
  'WHERE keeps the G films, ORDER BY sorts them shortest first, and LIMIT comes last.',
  [{'sql': "SELECT title, length FROM film\nWHERE rating = 'G'\nORDER BY length, title\nLIMIT 3;"}])
exit_(2, 'main', 'l2-exit', [
  m("In what order does SQL apply a query's clauses, by meaning?", ['SELECT, FROM, WHERE', 'FROM, WHERE, SELECT', 'WHERE, FROM, SELECT'], 1,
    "FROM, WHERE, SELECT: start from the table's rows, keep the rows that pass, then keep the columns. We write SELECT first, but it is applied last (then ORDER BY and LIMIT)."),
  m('SELECT rating FROM film returns 1,000 rows; with DISTINCT, 5. Why?',
    ['DISTINCT drops films whose rating is empty.', 'Without DISTINCT, the result keeps one row per film, repeats included.',
     'DISTINCT keeps only the first five rows.'], 1,
    'Without DISTINCT the result is a bag: one row per film, so each rating repeats. DISTINCT keeps one copy of each, giving the 5 ratings.'),
  m('What does UPDATE film_review SET stars = 1; do, with no WHERE?',
    ['It fails: UPDATE needs a WHERE.', 'It gives every review 1 star.', 'It changes only the first review.'], 1,
    'Every review gets 1 star. WHERE picks which rows change; with no WHERE, all of them do. SQL does not require a WHERE, which is why it is worth running the condition with SELECT first.'),
], place='replace', title='Exit ticket (one minute)', essay='What was clear today, what was confusing, and what would help?')

# ---------------- Lecture 3 ----------------
q(3, 'main', 'l3-cross', ('before', 'l3-cross'), 'A join with no condition',
  'film_actor has 5,462 rows and film has 1,000. How many rows does this query return?',
  ['5,462', '1,000', '6,462', '5,462,000'], 3,
  'With no condition, every row of film_actor is paired with every row of film: 5,462 × 1,000 pairs.',
  [{'sql': 'SELECT * FROM film_actor, film;'}])
q(3, 'main', 'l3-natural', ('after', 'l3-natural-q'), 'What NATURAL JOIN matches',
  "With ON f.film_id = fa.film_id, the join returns 5,462 rows. film and film_actor both have the columns film_id and last_update. How many rows does the NATURAL JOIN return?",
  ['5,462', '5,462,000', '0', 'An error'], 2,
  'NATURAL JOIN matches every column the two tables share by name, so it also requires equal last_update. No film_actor row has its film\'s exact last_update, so every pair is dropped, with no error. Write the condition yourself, with ON or USING.',
  [{'sql': 'SELECT COUNT(*)\nFROM film NATURAL JOIN film_actor;'}])
q(3, 'main', 'l3-both', ('after', 'l3-both2-q'), 'One row of film_actor is one film',
  'Count the actors in at least one Comedy film and at least one Horror film. This query joins one copy of film_actor to film_category twice, and returns 78. Is 78 the answer?',
  ['Yes: DISTINCT removes the repeats', 'No: x and y describe the same film, so it counts actors in a film that is both Comedy and Horror',
   'No: it needs a LEFT JOIN', 'No: it counts films, not actors'], 1,
  'Both x and y join to fa.film_id: one film. "A Comedy film and a Horror film" can be two films, so it needs two rows of film_actor for the same actor. With two copies of film_actor the answer is 194.',
  [{'sql': 'SELECT COUNT(DISTINCT fa.actor_id)\nFROM film_actor fa\nJOIN film_category x ON x.film_id = fa.film_id\nJOIN film_category y ON y.film_id = fa.film_id\nWHERE x.category_id = 5     -- Comedy\n  AND y.category_id = 11;   -- Horror'}])
q(3, 'main', 'l3-self', ('after', 'l3-self-lt'), 'What the < filter removes in a self join',
  'This self join pairs actors who share a last name. What extra rows appear if you remove AND a1.actor_id < a2.actor_id?',
  ['Each actor paired with itself', 'Each pair twice, once in each order', 'Both: self pairs and mirror pairs', 'None'], 2,
  'Both copies of actor hold every actor, so each actor matches itself, and A–B matches again as B–A. Requiring a1.actor_id < a2.actor_id keeps each pair exactly once.',
  [{'sql': 'SELECT a1.first_name, a2.first_name, a1.last_name\nFROM actor a1\nJOIN actor a2\n  ON a1.last_name = a2.last_name\n AND a1.actor_id < a2.actor_id;'}])
exit_(3, 'main', 'l3-close', [
  m('Actor 1 is in 19 films. How many titles does this query return?',
    ['19', '1,000', '1', '0'], 1,
    "The comma with no join condition pairs her 19 film_actor rows with all 1,000 films, and DISTINCT hides the repeats: 1,000 titles. Add ON f.film_id = fa.film_id.",
    [{'sql': 'SELECT DISTINCT f.title\nFROM film_actor fa, film f\nWHERE fa.actor_id = 1;'}]),
  m('Customer 291 made 64 rentals of 63 different films. How many rows does this query return?',
    ['63', '64', '1', '1,000'], 1,
    'A join keeps one row per matching pair: one per rental, so the film she rented twice appears twice. SELECT DISTINCT f.title gives 63.',
    [{'sql': 'SELECT f.title\nFROM rental r\nJOIN inventory i ON i.inventory_id = r.inventory_id\nJOIN film f ON f.film_id = i.film_id\nWHERE r.customer_id = 291;'}]),
  m('A query joins with ON f.film_id = fa.actor_id. What happens?',
    ['PostgreSQL refuses it', 'It runs, and matches film ids with actor ids by accident', 'It returns no rows', 'It means the same as ON f.film_id = fa.film_id'], 1,
    'Both are integers, so PostgreSQL runs it. For actor 1 it returns 19 rows of film 1, ACADEMY DINOSAUR. Check that both sides of every ON name the same thing.'),
])

# ---------------- Lecture 4 ----------------
q(4, 'sql', 'l4-cover', ('before', 'l4-cover-q'), 'Do a condition and its NOT cover every row?',
  "rental has 51,805 rows. WHERE return_date >= '2022-06-01' keeps 51,162 of them. How many rows does the NOT version keep?",
  ['643, the rest of the rows', 'Fewer than 643', 'More than 643', 'None'], 1,
  'A rental still out has a NULL return_date: both conditions are UNKNOWN for it, and WHERE keeps only TRUE. The NOT version keeps 402; 51,162 + 402 = 51,564, and the 241 rentals still out are in neither.',
  [{'sql': "SELECT COUNT(*) FROM rental\nWHERE NOT (return_date >= '2022-06-01');"}])
q(4, 'sql', 'l4-count', ('before', 'l4-count'), 'How many rows a LEFT JOIN returns',
  'film JOIN inventory returns 4,581 rows, one per copy. 42 films have no copies. How many rows does the LEFT JOIN return?',
  ['4,581', '4,623', '1,000', '4,539'], 1,
  'A LEFT JOIN keeps every joined row and adds one padded row for each film with no match: 4,581 + 42 = 4,623.',
  [{'sql': 'SELECT *\nFROM film f\nLEFT JOIN inventory i ON i.film_id = f.film_id;'}])
q(4, 'sql', 'l4-chain', ('after', 'l4-chain-q'), 'A plain JOIN after a LEFT JOIN',
  'The request: every film, with its rentals, including films never rented. How many distinct films does this query count?',
  ['1,000', '958', '42'], 1,
  'The LEFT JOIN keeps the 42 films with no copies, padded with NULL. The plain JOIN after it needs r.inventory_id = NULL, which is never TRUE, so the padded rows are dropped: 958. Make both joins LEFT JOINs.',
  [{'sql': 'SELECT COUNT(DISTINCT f.film_id)\nFROM film f\nLEFT JOIN inventory i ON i.film_id = f.film_id\nJOIN rental r ON r.inventory_id = i.inventory_id;'}])
q(4, 'sql', 'l4-full', ('after', 'l4-rf-full-q'), 'What a FULL JOIN keeps',
  'Actors: GRACE MOSTEL and ZERO CAGE. Customers: PATRICIA JOHNSON and GRACE ELLIS. The join matches on first_name. How many rows does the FULL JOIN return?',
  ['1', '2', '3', '4'], 2,
  'GRACE matches GRACE: one row. ZERO has no matching customer and PATRICIA has no matching actor: each is kept once, padded with NULL on the other side. 3 rows.',
  [{'sql': 'SELECT a.first_name AS actor, c.first_name AS customer\nFROM actor_s a\nFULL JOIN customer_s c ON c.first_name = a.first_name;'}])
exit_(4, 'sql', 'l4-close', [
  m('Which condition finds the addresses with no second line, where address2 is NULL?',
    ['address2 = NULL', 'address2 IS NULL', "address2 = ''", 'NOT address2'], 1,
    "Comparing with NULL gives UNKNOWN, never TRUE, so address2 = NULL keeps no rows. IS NULL is the test for a missing value. '' is an empty string, a real value."),
  m('What happens to a customer with no rental on July 4 in this query?',
    ['It appears once, with NULL for rental_id', 'It is dropped: WHERE tests its NULL rental_date, which is UNKNOWN',
     'It appears with July 4 as its date', 'The query fails'], 1,
    'WHERE runs after the join and drops the padded rows, so the LEFT JOIN acts like an inner join. Put conditions on the right table in ON.',
    [{'sql': "SELECT c.customer_id, r.rental_id\nFROM customer c\nLEFT JOIN rental r ON r.customer_id = c.customer_id\nWHERE r.rental_date >= '2026-07-04'\n  AND r.rental_date <  '2026-07-05';"}]),
  m('What does this query return?',
    ['Every customer', 'The customers who never rented', 'Rentals with no customer', 'No rows, ever'], 1,
    'Customers with no rental get one padded row, where every rental column is NULL. Keeping only those rows leaves the customers with no match.',
    [{'sql': 'SELECT c.customer_id\nFROM customer c\nLEFT JOIN rental r ON r.customer_id = c.customer_id\nWHERE r.rental_id IS NULL;'}]),
])

# ---------------- Lecture 5 ----------------
q(5, 'sql', 'l5-nwalk', ('after', 'l5-nwalk-q'), 'What aggregates do with NULL',
  'Five rentals; two are still out. What do COUNT(*), COUNT(return_date) and MAX(return_date) return on these rows?',
  ['5, 5 and NULL', '5, 3 and 2022-08-30', '3, 3 and 2022-08-30', '5, 3 and NULL'], 1,
  'COUNT(*) counts rows: 5. COUNT(return_date) and MAX skip NULLs: 3 dates, the latest August 30.',
  [{'out': ' rental_id | return_date\n-----------+-------------\n     11033 | 2022-08-09\n     11496 | [NULL]\n     11951 | 2022-08-26\n     12352 | [NULL]\n     14324 | 2022-08-30'}])
q(5, 'sql', 'l5-mystery', ('after', 'l5-mystery-q'), 'Groups without the group column',
  'What does this query return?',
  ['One row: 1,000', 'Five rows: the number of films of each rating, without saying which rating', '1,000 rows', 'An error: rating must be in SELECT'], 1,
  'GROUP BY rating forms 5 groups, and COUNT(*) runs once per group. The query is legal, but without rating in SELECT you can\'t tell which count is which.',
  [{'sql': 'SELECT COUNT(*)\nFROM film\nGROUP BY rating;'}])
q(5, 'sql', 'l5-having', ('before', 'l5-having-q'), 'Why an aggregate cannot go in WHERE',
  'Who rented more than 90 times? PostgreSQL refuses this query. Why?',
  ['COUNT needs a column name', 'WHERE checks one row at a time, before any group exists', 'The 90 must be in quotes', 'GROUP BY must come before WHERE'], 1,
  'The order of meaning is FROM, WHERE, GROUP BY, HAVING. When WHERE runs there are no groups yet, so there is nothing to count. A condition on a group goes in HAVING COUNT(*) > 90.',
  [{'sql': 'SELECT customer_id, COUNT(*)\nFROM rental\nWHERE COUNT(*) > 90\nGROUP BY customer_id;'}])
q(5, 'sql', 'l5-wh', ('before', 'l5-wh'), 'WHERE or HAVING?',
  'Which customers have more than two rentals still out? Condition A: the rental is still out. Condition B: the customer has more than two such rentals. Where does each go?',
  ['A in WHERE, B in HAVING', 'Both in WHERE', 'Both in HAVING', 'A in HAVING, B in WHERE'], 0,
  'A is about one rental, a single row: WHERE return_date IS NULL. B is about a whole group of rentals: HAVING COUNT(*) > 2.')
exit_(5, 'sql', 'l5-close', [
  m('Rentals per film, including films never rented: film LEFT JOIN inventory LEFT JOIN rental, grouped by film. Which count gives 0 for a film never rented?',
    ['COUNT(*)', 'COUNT(r.rental_id)', 'SUM(r.rental_id)', 'COUNT(DISTINCT f.film_id)'], 1,
    "A film never rented keeps one padded row. COUNT(*) counts that row: 1. COUNT(r.rental_id) skips its NULL: 0."),
  m('Why does PostgreSQL refuse this query?',
    ['MAX needs a WHERE', 'title is neither grouped nor aggregated: one row per rating cannot hold many titles',
     'rating must come last in SELECT', 'GROUP BY needs two columns'], 1,
    'Each output row stands for one rating, and a rating has many films. Every SELECT column must be in GROUP BY or inside an aggregate.',
    [{'sql': 'SELECT rating, title, MAX(length)\nFROM film\nGROUP BY rating;'}]),
  m("FAMILY SWEET is in both Children and Family. In this query, how many times does COUNT(*) count each of its rentals?",
    ['Once', 'Twice', 'Never', 'It depends on the store'], 1,
    'Each of its rentals joins to two film_category rows, one per category, and COUNT(*) counts rows. COUNT(DISTINCT r.rental_id) counts each rental once: 14,470, not 15,392.',
    [{'sql': "SELECT COUNT(*)\nFROM rental r\nJOIN inventory i ON i.inventory_id = r.inventory_id\nJOIN film_category fc ON fc.film_id = i.film_id\nJOIN category c ON c.category_id = fc.category_id\nWHERE c.name IN ('Children', 'Family');"}]),
])

# ---------------- Lecture 6 ----------------
q(6, 'sql', 'l6-one', ('before', 'l6-one'), 'A subquery after = must return one value',
  'Film 1, ACADEMY DINOSAUR, has 10 actors. What does this query return?',
  ['10 names', 'One name', 'An error'], 2,
  '= compares with one value, and this subquery returns 10: "more than one row returned by a subquery used as an expression". To ask whether a value is in a list, use IN.',
  [{'sql': 'SELECT first_name, last_name\nFROM actor\nWHERE actor_id = (SELECT actor_id\n                  FROM film_actor\n                  WHERE film_id = 1);'}])
q(6, 'sql', 'l6-join', ('before', 'l6-join'), 'A join or IN: which counts films?',
  'Toni Holt, customer 291, made 64 rentals of 63 different films. Which query returns 63?',
  ['The join: film JOIN inventory JOIN rental, WHERE r.customer_id = 291', 'IN: films whose film_id is in the list of film ids she rented',
   'Both', 'Neither'], 1,
  'The join keeps one row per rental, so the film she rented twice is counted twice: 64. IN asks of each film whether it is in the list: every film at most once, 63.')
q(6, 'sql', 'l6-unnest', ('after', 'l6-unnest-q'), 'When unnesting a subquery changes the answer',
  'A counts each film\'s copies with a subquery in SELECT; B uses a join and GROUP BY. Do they return the same rows?',
  ['Yes, the same rows', 'No: B drops the 42 films with no copies', 'No: A fails with an error', 'No: B counts each copy twice'], 1,
  'For a film with no copies, A\'s subquery returns 0. In B the film has no partner in the join, so it never forms a group: 958 rows instead of 1,000. LEFT JOIN with COUNT(i.inventory_id) matches A.',
  [{'sql': 'SELECT f.film_id,\n  (SELECT COUNT(*) FROM inventory i\n   WHERE i.film_id = f.film_id) AS copies\nFROM film f;                                  -- A'},
   {'sql': 'SELECT f.film_id, COUNT(*) AS copies\nFROM film f\nJOIN inventory i ON i.film_id = f.film_id\nGROUP BY f.film_id;                           -- B'}])
q(6, 'sql', 'l6-mono', ('after', 'l6-mono-q'), 'Can adding a row remove an answer?',
  'A query is monotone if adding rows to its tables can never remove a row from its answer. Which query is monotone?',
  ['Actors in some Sci-Fi film', 'Films with every copy at store 1', 'Both', 'Neither'], 0,
  'Adding a row to film_actor can only give an actor more films, so "some" answers only grow. Adding one copy at store 2 creates a counterexample and removes a film from "every". A plain join is monotone, so it can\'t express "every".')
exit_(6, 'sql', 'l6-close', [
  m('This query returns no days at all, because 241 rentals are still out and their return_date is NULL. Why does one NULL block every day?',
    ['NOT IN skips NULLs', "day <> NULL is UNKNOWN, so day NOT IN (…) is never TRUE", 'NULL equals every date', 'The subquery fails'], 1,
    'NOT IN means "different from every value": day <> v1 AND day <> v2 AND … day <> NULL. One UNKNOWN keeps the whole test from being TRUE. Use NOT EXISTS, or keep NULLs out of the list.',
    [{'sql': 'SELECT DISTINCT rental_date::date AS day\nFROM rental\nWHERE rental_date::date NOT IN\n  (SELECT return_date::date FROM rental);'}]),
  m('In this correlated subquery, which rating does f.rating refer to?',
    ['Every rating at once', 'The rating of the outer film being tested', 'The first rating in the table', 'NULL'], 1,
    'A correlated subquery runs for each outer row and uses that row\'s values: for each film f, the average length of the films with f\'s rating.',
    [{'sql': 'SELECT f.title\nFROM film f\nWHERE f.length > (SELECT AVG(f2.length)\n                  FROM film f2\n                  WHERE f2.rating = f.rating);'}]),
  m('Which condition keeps the films with every copy at store 1?',
    ['WHERE EXISTS (a copy of f at store 1)', 'WHERE NOT EXISTS (a copy of f not at store 1)',
     'JOIN inventory, WHERE store_id = 1', 'WHERE film_id IN (film ids of copies at store 1)'], 1,
    '"Every copy at store 1" means "no copy elsewhere": look for a counterexample, and keep the film when there is none. The other three find films with some copy at store 1.'),
])

# ---------------- Lecture 7 ----------------
q(7, 'sql', 'l7-four', ('after', 'l7-tw0'), 'UNION ALL, UNION, INTERSECT and EXCEPT',
  "Film 1's categories are Games, New and Travel; film 9's are Children, Horror and Travel. How many rows do UNION ALL, UNION, INTERSECT and EXCEPT (film 1 first) return?",
  ['6, 5, 1 and 2', '6, 6, 1 and 2', '5, 5, 1 and 3', '6, 5, 2 and 2'], 0,
  'UNION ALL stacks all 6 rows. UNION removes the repeated Travel: 5. INTERSECT keeps the row in both: Travel. EXCEPT keeps film 1\'s rows not in film 9: Games and New.')
q(7, 'sql', 'l7-compat', ('before', 'l7-compat-q'), 'When two queries line up',
  'Will this query run?',
  ['No: the column names differ', 'Yes: columns line up by position and type, and the names come from the first query',
   'No: the two queries read different tables', 'Yes, but it returns 0 rows'], 1,
  'A set operation needs the same number of columns, with matching types, position by position. Here text meets text and an integer meets an integer, so it runs and returns ACADEMY DINOSAUR 1 and PENELOPE 1.',
  [{'sql': 'SELECT title, film_id FROM film WHERE film_id = 1\nUNION\nSELECT first_name, actor_id FROM actor WHERE actor_id = 1;'}])
q(7, 'sql', 'l7-swap', ('before', 'l7-swap'), 'Does the order of the two queries matter?',
  'Which set operations give the same result when you swap their two queries?',
  ['All three', 'UNION and INTERSECT, but not EXCEPT', 'EXCEPT only', 'None of them'], 1,
  'UNION ("in either") and INTERSECT ("in both") are symmetric. EXCEPT keeps the first result\'s rows that are not in the second: swapping the sides asks a different question.')
q(7, 'sql', 'l7-bug', ('after', 'l7-every-bug-q'), 'A subquery that is no longer correlated',
  'The question: how many films have every copy at store 1 (the answer is 238). This query runs and returns 0. Why?',
  ['NOT EXISTS cannot be combined with COUNT', "The subquery's FROM lists its own film f, so it no longer refers to the outer film",
   'store_id contains NULLs', 'The <> should be !='], 1,
  'Inside the subquery, f now names a new copy of film, joined to inventory. The subquery finds a copy not at store 1 for some film, whatever the outer film is, so NOT EXISTS is false for every film. Remove film f from the subquery\'s FROM.',
  [{'sql': 'SELECT COUNT(*) FROM film f\nWHERE NOT EXISTS (\n  SELECT 1 FROM inventory i, film f\n  WHERE i.film_id = f.film_id\n    AND i.store_id <> 1);'}])
exit_(7, 'sql', 'l7-close', [
  m('Pagila has 200 actors and 999 customers. Which query counts every person, 1,199?',
    ['actor names UNION customer names', 'actor names UNION ALL customer names', 'actor names INTERSECT customer names', 'actor names EXCEPT customer names'], 1,
    'UNION removes repeated rows, so two people with the same name count once: 1,179. UNION ALL keeps every row.'),
  m('Which query finds the customers who rented in July but not in August?',
    ['July UNION August', 'July INTERSECT August', 'July EXCEPT August', 'August EXCEPT July'], 2,
    'EXCEPT keeps the rows of the first result that are not in the second: July\'s customers, minus August\'s. The order matters.'),
  m('What happens when you run this query?',
    ['It returns 1,199 rows', 'An error: column 1 is an integer in one query and text in the other',
     'It runs, with column names from the second query', 'It runs and returns 0 rows'], 1,
    'Set operations line columns up by position, and each pair must have compatible types. actor_id is an integer and first_name is text: "UNION types integer and text cannot be matched".',
    [{'sql': 'SELECT actor_id, first_name FROM actor\nUNION\nSELECT first_name, customer_id FROM customer;'}]),
])
