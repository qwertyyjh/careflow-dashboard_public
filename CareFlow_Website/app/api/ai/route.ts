const disabledResponse = () =>
  Response.json(
    { error: "AI LLM 기능이 비활성화되어 있습니다." },
    {
      status: 404,
      headers: { "Cache-Control": "no-store" },
    },
  );

export async function POST() {
  return disabledResponse();
}
