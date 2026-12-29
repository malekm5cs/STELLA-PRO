ALTER TABLE public.threads
  ADD COLUMN pinned boolean NOT NULL DEFAULT false,
  ADD COLUMN preview text NOT NULL DEFAULT '',
  ADD COLUMN message_count integer NOT NULL DEFAULT 0;