// Публичные настройки Supabase. Их безопасно хранить в репозитории:
// публикуемый ключ защищён правилами доступа (RLS) из supabase/schema.sql.
// Секретный ключ (service_role) и пароль базы сюда НЕ записывать.
// Значения берутся в Supabase: Connect → Project URL и Publishable key.
window.CONFIG = {
  SUPABASE_URL: "https://YOUR-PROJECT-REF.supabase.co",
  SUPABASE_PUBLISHABLE_KEY: "YOUR-PUBLISHABLE-KEY"
};
