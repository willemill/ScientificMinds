
-- Update timestamp helper
CREATE OR REPLACE FUNCTION public.update_updated_at_column()
RETURNS TRIGGER AS $$
BEGIN
  NEW.updated_at = now();
  RETURN NEW;
END;
$$ LANGUAGE plpgsql SET search_path = public;

-- Profiles
CREATE TABLE public.profiles (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL UNIQUE REFERENCES auth.users(id) ON DELETE CASCADE,
  display_name TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
ALTER TABLE public.profiles ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Profiles viewable by authenticated" ON public.profiles FOR SELECT TO authenticated USING (true);
CREATE POLICY "Users insert own profile" ON public.profiles FOR INSERT TO authenticated WITH CHECK (auth.uid() = user_id);
CREATE POLICY "Users update own profile" ON public.profiles FOR UPDATE TO authenticated USING (auth.uid() = user_id);
CREATE TRIGGER update_profiles_updated_at BEFORE UPDATE ON public.profiles FOR EACH ROW EXECUTE FUNCTION public.update_updated_at_column();

-- Auto-create profile
CREATE OR REPLACE FUNCTION public.handle_new_user()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER SET search_path = public
AS $$
BEGIN
  INSERT INTO public.profiles (user_id, display_name)
  VALUES (NEW.id, COALESCE(NEW.raw_user_meta_data->>'display_name', split_part(NEW.email, '@', 1)));
  RETURN NEW;
END;
$$;
CREATE TRIGGER on_auth_user_created
  AFTER INSERT ON auth.users
  FOR EACH ROW EXECUTE FUNCTION public.handle_new_user();

-- Queries (saved reports)
CREATE TABLE public.queries (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  target TEXT NOT NULL,
  query_text TEXT NOT NULL,
  report JSONB,
  sources JSONB,
  narrative TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
ALTER TABLE public.queries ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Users select own queries" ON public.queries FOR SELECT TO authenticated USING (auth.uid() = user_id);
CREATE POLICY "Users insert own queries" ON public.queries FOR INSERT TO authenticated WITH CHECK (auth.uid() = user_id);
CREATE POLICY "Users update own queries" ON public.queries FOR UPDATE TO authenticated USING (auth.uid() = user_id);
CREATE POLICY "Users delete own queries" ON public.queries FOR DELETE TO authenticated USING (auth.uid() = user_id);
CREATE INDEX idx_queries_user_created ON public.queries(user_id, created_at DESC);
CREATE TRIGGER update_queries_updated_at BEFORE UPDATE ON public.queries FOR EACH ROW EXECUTE FUNCTION public.update_updated_at_column();

-- Proprietary trials (mock database)
CREATE TABLE public.proprietary_trials (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  internal_id TEXT NOT NULL UNIQUE,
  target TEXT NOT NULL,
  drug_name TEXT NOT NULL,
  phase TEXT,
  status TEXT,
  indication TEXT,
  mechanism_notes TEXT,
  internal_failure_analysis TEXT,
  biomarker_context TEXT,
  off_target_effects TEXT,
  internal_commentary TEXT,
  outcome TEXT,
  year INT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
ALTER TABLE public.proprietary_trials ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Authenticated can read proprietary trials" ON public.proprietary_trials FOR SELECT TO authenticated USING (true);
CREATE INDEX idx_prop_trials_target ON public.proprietary_trials(target);
