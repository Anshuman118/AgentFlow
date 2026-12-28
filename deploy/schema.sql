BEGIN;
CREATE SCHEMA agentflow;
REVOKE ALL ON SCHEMA agentflow FROM PUBLIC;
CREATE TABLE agentflow.reviews (
 rowid bigserial UNIQUE,
	id text PRIMARY KEY NOT NULL,
	owner text NOT NULL,
	key text NOT NULL,
	original text NOT NULL,
	created bigint NOT NULL,
	expires bigint NOT NULL,
	status text DEFAULT 'pending' NOT NULL,
	note text DEFAULT '' NOT NULL,
	output text,
	decided bigint,
	delivery text,
	attempted bigint,
	receipt text,
	source text NOT NULL
);

CREATE UNIQUE INDEX one_intent ON agentflow.reviews (owner,key);
CREATE TABLE agentflow.jobs (
	id text PRIMARY KEY NOT NULL,
	owner text NOT NULL,
	config text NOT NULL,
	due bigint NOT NULL,
	period bigint NOT NULL,
	result text
);

CREATE TABLE agentflow.settings (
	owner text NOT NULL,
	name text NOT NULL,
	value text NOT NULL
);

CREATE UNIQUE INDEX one_setting ON agentflow.settings (owner,name);
CREATE TABLE agentflow.shares (
	id text PRIMARY KEY NOT NULL,
	owner text NOT NULL,
	email text NOT NULL,
	role text NOT NULL,
	actor text
);

CREATE TABLE agentflow.clients (owner text PRIMARY KEY, digest text UNIQUE NOT NULL);
REVOKE ALL ON ALL TABLES IN SCHEMA agentflow FROM PUBLIC;
COMMIT;
