export type PatientAgeInput = {
  birth_date?: string | null;
  birth_year?: number | null;
};

function parseDateOnly(value: string) {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value);
  if (!match) return null;
  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  const date = new Date(year, month - 1, day);
  return date.getFullYear() === year && date.getMonth() === month - 1 && date.getDate() === day ? date : null;
}

function birthDateOf({ birth_date, birth_year }: PatientAgeInput) {
  if (birth_date) {
    const parsed = parseDateOnly(birth_date);
    if (parsed) return parsed;
  }
  return birth_year && birth_year >= 1900 ? new Date(birth_year, 0, 1) : null;
}

export function patientAgeLabel({ birth_date, birth_year }: PatientAgeInput, showKoreanAge = false) {
  const birthDate = birthDateOf({ birth_date, birth_year });
  if (!birthDate) return "나이·생년월일 미입력";
  const today = new Date();
  let internationalAge = today.getFullYear() - birthDate.getFullYear();
  if (today.getMonth() < birthDate.getMonth() || (today.getMonth() === birthDate.getMonth() && today.getDate() < birthDate.getDate())) internationalAge -= 1;
  internationalAge = Math.max(0, internationalAge);
  const koreanAge = today.getFullYear() - birthDate.getFullYear() + 1;
  const birthLabel = birth_date ? `${birthDate.getFullYear()}. ${String(birthDate.getMonth() + 1).padStart(2, "0")}. ${String(birthDate.getDate()).padStart(2, "0")}.` : `${birthDate.getFullYear()}년생`;
  return showKoreanAge ? `만 ${internationalAge}세 (한국식 ${koreanAge}세) · ${birthLabel}` : `만 ${internationalAge}세 · ${birthLabel}`;
}

export function legacyBirthYear(birthDate: string) {
  return parseDateOnly(birthDate)?.getFullYear() ?? null;
}
