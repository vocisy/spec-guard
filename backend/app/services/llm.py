import asyncio
import json
import logging
from typing import Any, Literal

from google import genai
from google.genai import types
from pydantic import BaseModel, Field

from app.config import settings

logger = logging.getLogger(__name__)


class ExtractedRequirement(BaseModel):
    category: Literal["functional", "non_functional", "constraint", "business"]
    priority: Literal["low", "medium", "high"]
    text: str = Field(..., description="Четкая атомарная формулировка требования на русском языке")
    source_quote: str = Field(..., description="Короткая точная цитата из документа-источника")


class ExtractionResponse(BaseModel):
    requirements: list[ExtractedRequirement]


class AuditFinding(BaseModel):
    requirement_code: str = Field(..., description="Код проверяемого требования, например REQ-001")
    issue_type: Literal["ambiguity", "conflict", "missing_detail"]
    severity: Literal["critical", "warning", "info"]
    conflicting_requirement_code: str | None = Field(
        default=None,
        description="Код конфликтующего требования, если issue_type=conflict, иначе null",
    )
    explanation: str = Field(..., description="Конкретное объяснение проблемы на русском языке")
    suggested_fix: str = Field(
        ...,
        description="Готовая переписанная формулировка требования, устраняющая проблему",
    )


class AuditResponse(BaseModel):
    findings: list[AuditFinding]


class LLMService:
    def __init__(self) -> None:
        self._client: genai.Client | None = None

    def _get_client(self) -> genai.Client:
        if self._client is None:
            if not settings.gemini_api_key:
                raise RuntimeError("GEMINI_API_KEY is not configured")
            self._client = genai.Client(api_key=settings.gemini_api_key)
        return self._client

    def _thinking_config(self) -> types.ThinkingConfig:
        return types.ThinkingConfig(thinking_level=settings.thinking_level)

    async def _call_with_retry(self, fn: Any, attempts: int = 3) -> Any:
        last_err: Exception | None = None
        for attempt in range(1, attempts + 1):
            try:
                return await asyncio.to_thread(fn)
            except Exception as exc:
                last_err = exc
                logger.warning("Gemini API attempt %d/%d failed: %s", attempt, attempts, exc)
                if attempt < attempts:
                    await asyncio.sleep(1.5 * (2 ** (attempt - 1)))
        raise RuntimeError(f"Gemini API failed after {attempts} attempts: {last_err}") from last_err

    async def extract_requirements(self, filename: str, raw_text: str) -> list[ExtractedRequirement]:
        # Limit per-document input to keep prompts fast and focused
        excerpt = raw_text[:28000]
        prompt = f"""Ты ведущий системный аналитик. Проанализируй технический документ "{filename}" и извлеки из него от 5 до 10 наиболее важных, атомарных и проверяемых требований (функциональных, нефункциональных, ограничений или бизнес-правил).

Правила:
- Формулируй `text` на русском языке, кратко и четко (1-2 предложения), сохраняя конкретные технические термины, названия сервисов, числа и протоколы из оригинала.
- `source_quote` бери дословно из текста документа (до 240 символов).
- Не выдумывай факты, которых нет в тексте.
- Избегай дубликатов.

Текст документа:
\"\"\"
{excerpt}
\"\"\""""

        def _run() -> ExtractionResponse:
            client = self._get_client()
            resp = client.models.generate_content(
                model=settings.llm_model,
                contents=prompt,
                config=types.GenerateContentConfig(
                    thinking_config=self._thinking_config(),
                    response_mime_type="application/json",
                    response_schema=ExtractionResponse,
                    temperature=0.2,
                ),
            )
            return ExtractionResponse.model_validate_json(resp.text)

        parsed: ExtractionResponse = await self._call_with_retry(_run)
        return parsed.requirements

    async def audit_requirements_batch(
        self,
        batch_items: list[dict[str, Any]],
        all_codes: list[dict[str, str]],
    ) -> list[AuditFinding]:
        catalog_text = "\n".join(
            f"- {item['code']}: {item['text'][:180]}" for item in all_codes[:60]
        )
        items_json = json.dumps(batch_items, ensure_ascii=False, indent=2)

        prompt = f"""Ты эксперт по аудиту технических спецификаций и архитектурной документации. Проверь следующую пачку требований, используя предоставленный кросс-документный RAG-контекст и краткий список всех требований проекта.

Ищи реальные проблемы трех типов:
1. `conflict`: прямое противоречие или несогласованность с другим документом/требованием (например, разные сроки, разные БД, противоречащие модели доставки или владения данными). По возможности укажи `conflicting_requirement_code`.
2. `ambiguity`: размытая, субъективная или неизмеримая формулировка без критериев приемки/метрик.
3. `missing_detail`: отсутствует важное техническое ограничение, обработка ошибок, граница ответственности или параметр безопасности/эксплуатации.

Правила:
- Выдавай только существенные, обоснованные замечания (обычно 0-2 на требование, не придумывай воду).
- `explanation` пиши конкретно на русском языке со ссылкой на документ/факт из контекста.
- `suggested_fix` должен быть готовым, самостоятельным текстом требования, который полностью заменит исходную формулировку.
- Не используй длинное тире в ответах.

Каталог всех требований проекта:
{catalog_text}

Проверяемая пачка требований и найденный RAG-контекст из других разделов/документов:
{items_json}"""

        def _run() -> AuditResponse:
            client = self._get_client()
            resp = client.models.generate_content(
                model=settings.llm_model,
                contents=prompt,
                config=types.GenerateContentConfig(
                    thinking_config=self._thinking_config(),
                    response_mime_type="application/json",
                    response_schema=AuditResponse,
                    temperature=0.2,
                ),
            )
            return AuditResponse.model_validate_json(resp.text)

        parsed: AuditResponse = await self._call_with_retry(_run)
        return parsed.findings

    async def rag_chat(
        self,
        question: str,
        context_chunks: list[dict[str, Any]],
        history: list[dict[str, str]],
    ) -> str:
        numbered_context = "\n\n".join(
            f"[{i}] Файл: {c['filename']}"
            + (f" | Раздел: {c['section_title']}" if c.get("section_title") else "")
            + f" | Чанк #{c['chunk_index']}\n{c['content']}"
            for i, c in enumerate(context_chunks, start=1)
        )
        history_block = "\n".join(
            f"{'Пользователь' if m['role'] == 'user' else 'Ассистент'}: {m['content']}"
            for m in history[-6:]
        )

        prompt = f"""Ты SpecGuard, ассистент для работы с технической документацией проекта.
Отвечай на русском языке, опираясь строго на приведенные ниже фрагменты документов.

Правила:
- После каждого существенного утверждения ставь ссылку на источник в квадратных скобках, например [1] или [2].
- Если ответа нет в контексте, прямо скажи, что в загруженных документах проекта эта информация отсутствует.
- Пиши структурированно и по делу, без воды и без длинных тире.

История диалога:
{history_block or '(пусто)'}

Контекст из базы знаний проекта:
{numbered_context or '(нет подходящих фрагментов)'}

Вопрос пользователя: {question}"""

        def _run() -> str:
            client = self._get_client()
            resp = client.models.generate_content(
                model=settings.llm_model,
                contents=prompt,
                config=types.GenerateContentConfig(
                    thinking_config=self._thinking_config(),
                    temperature=0.25,
                ),
            )
            return (resp.text or "").strip()

        return await self._call_with_retry(_run)


llm_service = LLMService()
