CREATE TABLE "sign_in_failures" (
	"seq" bigint GENERATED ALWAYS AS IDENTITY (sequence name "sign_in_failures_seq_seq" INCREMENT BY 1 MINVALUE 1 MAXVALUE 9223372036854775807 START WITH 1 CACHE 1),
	"id" uuid PRIMARY KEY NOT NULL,
	"email" text NOT NULL,
	"client" text NOT NULL,
	"failed_at" timestamp with time zone NOT NULL
);
