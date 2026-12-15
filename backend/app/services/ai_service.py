"""AI service powered by Google google-genai (gemini-2.5-flash) with optional Groq fallback."""

from __future__ import annotations

import json
import logging
import re
from datetime import datetime, timezone
from typing import Dict, List, Optional, Tuple

import httpx
from google import genai
from google.genai import types

from app.config import Settings
from app.schemas import (
    AIProvider,
    Article,
    ArticleQARequest,
    ArticleQAResponse,
    BriefingSection,
    DailyBriefingResponse,
    FeedChatRequest,
    FeedChatResponse,
    NewsCategory,
    VibeCheckRequest,
    VibeCheckResponse,
)

logger = logging.getLogger(__name__)

_VALID_SENTIMENTS = {"bullish", "bearish", "neutral", "urgent", "analytical"}


class AIServiceUnavailableError(Exception):
    """Raised when no AI provider is configured or all configured providers fail."""


def _is_configured(value: str, placeholder: str) -> bool:
    cleaned = value.strip()
    return bool(cleaned and cleaned != placeholder)


def _strip_json_fences(raw_text: str) -> str:
    text = raw_text.strip()
    fence_match = re.search(r"```(?:json)?\s*(.*?)\s*```", text, re.DOTALL | re.IGNORECASE)
    if fence_match:
        return fence_match.group(1).strip()
    return text


def _parse_json_object(raw_text: str) -> Optional[dict]:
    cleaned = _strip_json_fences(raw_text)
    try:
        parsed = json.loads(cleaned)
        return parsed if isinstance(parsed, dict) else None
    except json.JSONDecodeError:
        start = cleaned.find("{")
        end = cleaned.rfind("}")
        if start != -1 and end > start:
            try:
                parsed = json.loads(cleaned[start : end + 1])
                return parsed if isinstance(parsed, dict) else None
            except json.JSONDecodeError:
                return None
        return None


class AIService:
    """Provides Vibe Check, Article Q&A, and Daily Briefing via Gemini with optional Groq fallback."""

    def __init__(self, settings: Settings, http_client: Optional[httpx.AsyncClient] = None) -> None:
        self._settings = settings
        self._http_client = http_client
        self._gemini_client: Optional[genai.Client] = None
        if _is_configured(settings.gemini_api_key, "your_gemini_api_key_here"):
            self._gemini_client = genai.Client(api_key=settings.gemini_api_key.strip())

    @property
    def gemini_enabled(self) -> bool:
        return self._gemini_client is not None

    @property
    def groq_enabled(self) -> bool:
        return _is_configured(self._settings.groq_api_key, "your_groq_api_key_here")

    async def generate_vibe_check(self, payload: VibeCheckRequest) -> VibeCheckResponse:
        """Generate a 3-bullet Vibe Check summary and sentiment tag for an article."""
        system_instruction = (
            "You are PulseRead's editorial AI analyst. Produce a crisp, factual 3-bullet 'Vibe Check' "
            "summary of the news article. Return ONLY valid JSON with keys: "
            '"bullets" (array of exactly 3 concise strings: 1=what happened, 2=why it matters, 3=takeaway/vibe), '
            '"vibe_label" (2-4 word tone summary, e.g. "Cautiously Optimistic"), and '
            '"sentiment" (one of: "bullish", "bearish", "neutral", "urgent", "analytical").'
        )
        prompt = (
            f"Category: {payload.category}\n"
            f"Source: {payload.source_name or 'Unknown'}\n"
            f"Title: {payload.title}\n"
            f"Description: {payload.description}\n"
            f"Content: {payload.content}\n"
        )

        raw_text, provider, model = await self._generate_text(
            prompt=prompt,
            system_instruction=system_instruction,
            expect_json=True,
        )
        parsed = _parse_json_object(raw_text) or {}

        bullets_raw = parsed.get("bullets")
        bullets: List[str] = []
        if isinstance(bullets_raw, list):
            bullets = [str(b).strip().lstrip("-• ").strip() for b in bullets_raw if str(b).strip()]

        if len(bullets) < 3:
            lines = [
                line.strip().lstrip("-•*0123456789.) ").strip()
                for line in raw_text.splitlines()
                if line.strip() and not line.strip().startswith(("{", "}", "```"))
            ]
            for line in lines:
                if line not in bullets:
                    bullets.append(line)
                if len(bullets) == 3:
                    break

        while len(bullets) < 3:
            fallback = payload.description or payload.title
            bullets.append(fallback[:180])
        bullets = bullets[:3]

        sentiment = str(parsed.get("sentiment", "neutral")).lower().strip()
        if sentiment not in _VALID_SENTIMENTS:
            sentiment = "neutral"

        vibe_label = str(parsed.get("vibe_label") or "Balanced Read").strip()[:48]

        return VibeCheckResponse(
            article_id=payload.article_id,
            bullets=bullets,
            vibe_label=vibe_label,
            sentiment=sentiment,  # type: ignore[arg-type]
            provider=provider,
            model=model,
        )

    async def answer_article_question(self, payload: ArticleQARequest) -> ArticleQAResponse:
        """Answer a user question grounded strictly in the provided article."""
        article = payload.article
        system_instruction = (
            "You are PulseRead's article assistant. Answer the user's question concisely and clearly, "
            "grounded strictly in the provided article details. If the provided snippet lacks enough "
            "information to answer part of the question, state that plainly instead of inventing facts."
        )

        history_block = ""
        if payload.history:
            recent = payload.history[-6:]
            formatted = [f"{msg.role.upper()}: {msg.content}" for msg in recent]
            history_block = "\nPrevious conversation:\n" + "\n".join(formatted) + "\n"

        prompt = (
            f"Article Title: {article.title}\n"
            f"Source: {article.source_name} | Category: {article.category} | Published: {article.published_at}\n"
            f"Description: {article.description}\n"
            f"Content: {article.content}\n"
            f"{history_block}\n"
            f"User Question: {payload.question}"
        )

        answer, provider, model = await self._generate_text(
            prompt=prompt,
            system_instruction=system_instruction,
            expect_json=False,
        )
        return ArticleQAResponse(
            article_id=article.id,
            question=payload.question,
            answer=answer.strip(),
            provider=provider,
            model=model,
        )

    async def generate_daily_briefing(
        self,
        inferred_interests: List[NewsCategory],
        recent_articles_by_cat: Dict[NewsCategory, List[Article]],
        history_titles: List[str],
        saved_titles: List[str],
        history_count: int,
        saved_count: int,
    ) -> DailyBriefingResponse:
        """Synthesize a personalized Daily Briefing from reading history and fresh headlines."""
        system_instruction = (
            "You are PulseRead's Daily Briefing editor. Create a personalized morning news briefing "
            "tailored to the reader's interests. Return ONLY valid JSON with keys:\n"
            '- "headline": short engaging title (string)\n'
            '- "summary": 2-3 sentence personalized executive overview (string)\n'
            '- "sections": array of objects, each with "category" (one of tech, finance, global, sports), '
            '"takeaway" (2 concise sentences synthesizing the headlines), and "highlighted_titles" (array of 1-3 exact headline strings from the input).'
        )

        headlines_blocks: List[str] = []
        for cat in inferred_interests:
            cat_articles = recent_articles_by_cat.get(cat, [])
            if not cat_articles:
                continue
            lines = [
                f"  - {a.title} ({a.source_name}): {a.description[:160]}"
                for a in cat_articles[:5]
            ]
            headlines_blocks.append(f"[{cat.upper()}]\n" + "\n".join(lines))

        prompt = (
            f"Reader's top categories (ordered by engagement): {', '.join(inferred_interests)}\n"
            f"Recently read titles: {', '.join(history_titles[:8]) or 'None yet'}\n"
            f"Saved article titles: {', '.join(saved_titles[:6]) or 'None yet'}\n\n"
            "Latest headlines to synthesize:\n"
            + ("\n\n".join(headlines_blocks) if headlines_blocks else "No fresh headlines available.")
        )

        raw_text, provider, model = await self._generate_text(
            prompt=prompt,
            system_instruction=system_instruction,
            expect_json=True,
        )
        parsed = _parse_json_object(raw_text) or {}

        sections: List[BriefingSection] = []
        raw_sections = parsed.get("sections")
        if isinstance(raw_sections, list):
            for sec in raw_sections:
                if not isinstance(sec, dict):
                    continue
                cat = str(sec.get("category", "")).lower().strip()
                if cat not in ("tech", "finance", "global", "sports"):
                    continue
                takeaway = str(sec.get("takeaway") or "").strip()
                titles = [
                    str(t).strip()
                    for t in (sec.get("highlighted_titles") or [])
                    if str(t).strip()
                ][:3]
                if takeaway:
                    sections.append(
                        BriefingSection(
                            category=cat,  # type: ignore[arg-type]
                            takeaway=takeaway,
                            highlighted_titles=titles,
                        )
                    )

        if not sections:
            for cat in inferred_interests:
                cat_articles = recent_articles_by_cat.get(cat, [])
                if cat_articles:
                    sections.append(
                        BriefingSection(
                            category=cat,
                            takeaway=cat_articles[0].description or cat_articles[0].title,
                            highlighted_titles=[a.title for a in cat_articles[:2]],
                        )
                    )

        headline = str(parsed.get("headline") or "Your PulseRead Daily Briefing").strip()
        summary = str(parsed.get("summary") or raw_text[:400]).strip()

        return DailyBriefingResponse(
            headline=headline,
            summary=summary,
            sections=sections,
            inferred_interests=inferred_interests,
            based_on_history_count=history_count,
            based_on_saved_count=saved_count,
            generated_at=datetime.now(timezone.utc),
            provider=provider,
            model=model,
        )

    async def _generate_text(
        self,
        prompt: str,
        system_instruction: str,
        expect_json: bool = False,
    ) -> Tuple[str, AIProvider, str]:
        """Try Gemini primary provider first; fall back to Groq only if configured."""
        errors: List[str] = []

        if self._gemini_client is not None:
            try:
                config_kwargs: dict = {
                    "system_instruction": system_instruction,
                    "temperature": 0.3,
                }
                if expect_json:
                    config_kwargs["response_mime_type"] = "application/json"

                response = await self._gemini_client.aio.models.generate_content(
                    model=self._settings.gemini_model,
                    contents=prompt,
                    config=types.GenerateContentConfig(**config_kwargs),
                )
                text = (response.text or "").strip()
                if text:
                    return text, "gemini", self._settings.gemini_model
                errors.append("Gemini returned an empty response.")
            except Exception as exc:
                logger.warning("Gemini generation failed: %s", exc)
                errors.append(f"Gemini error: {exc}")

        if self.groq_enabled:
            try:
                text = await self._call_groq(
                    prompt=prompt,
                    system_instruction=system_instruction,
                    expect_json=expect_json,
                )
                return text, "groq", self._settings.groq_model
            except Exception as exc:
                logger.warning("Groq fallback failed: %s", exc)
                errors.append(f"Groq error: {exc}")

        if not self.gemini_enabled and not self.groq_enabled:
            return self._local_fallback(prompt, system_instruction, expect_json), "local", "extractive-v1"

        raise AIServiceUnavailableError("AI generation failed: " + " | ".join(errors))

    async def chat_with_news(
        self,
        payload: FeedChatRequest,
        saved_titles: List[str],
        history_titles: List[str],
    ) -> FeedChatResponse:
        """Multi-article conversational assistant grounded in the active feed and user library."""
        system_instruction = (
            "You are PulseBot, PulseRead's news concierge chatbot. Help the reader explore, "
            "compare, or summarize stories across the provided feed articles and their saved/history "
            "titles. Be concise, accurate, and cite exact article titles when referencing stories."
        )
        article_lines = [
            f"- [{a.category.upper()}] {a.title} ({a.source_name}): {a.description[:180]}"
            for a in payload.articles[:10]
        ]
        history_block = ""
        if payload.history:
            recent = payload.history[-6:]
            history_block = "\nRecent chat:\n" + "\n".join(
                f"{m.role.upper()}: {m.content}" for m in recent
            )

        prompt = (
            f"Active category: {payload.category}\n"
            f"Feed articles:\n" + ("\n".join(article_lines) or "No articles provided.") + "\n"
            f"User saved titles: {', '.join(saved_titles[:6]) or 'None'}\n"
            f"User history titles: {', '.join(history_titles[:6]) or 'None'}\n"
            f"{history_block}\n"
            f"User message: {payload.message}"
        )

        reply, provider, model = await self._generate_text(
            prompt=prompt,
            system_instruction=system_instruction,
            expect_json=False,
        )
        referenced = [
            a.title for a in payload.articles[:10] if a.title.lower() in reply.lower()
        ][:3]
        if not referenced and payload.articles:
            referenced = [a.title for a in payload.articles[:2]]

        return FeedChatResponse(
            reply=reply.strip(),
            referenced_titles=referenced,
            provider=provider,
            model=model,
        )

    @staticmethod
    def _local_fallback(prompt: str, system_instruction: str, expect_json: bool) -> str:
        """Deterministic server-side fallback when no external AI API key is configured."""
        lines = [line.strip() for line in prompt.splitlines() if line.strip()]
        if "Vibe Check" in system_instruction:
            title = next((l.split(":", 1)[1].strip() for l in lines if l.startswith("Title:")), "Top story")
            desc = next((l.split(":", 1)[1].strip() for l in lines if l.startswith("Description:")), "")
            content = next((l.split(":", 1)[1].strip() for l in lines if l.startswith("Content:")), "")
            source = next((l.split(":", 1)[1].strip() for l in lines if l.startswith("Source:")), "News source")
            bullets = [
                f"Headline: {title}",
                f"Context: {desc or content or 'Coverage reported by ' + source}."[:180],
                f"Takeaway: Reported via {source}; open Reading Mode to explore details or ask Q&A.",
            ]
            return json.dumps(
                {
                    "bullets": bullets,
                    "vibe_label": "Quick Digest",
                    "sentiment": "analytical",
                }
            )
        if "Daily Briefing" in system_instruction and expect_json:
            headline_lines = [l.lstrip("- ").strip() for l in lines if l.startswith("- ")]
            return json.dumps(
                {
                    "headline": "PulseRead Local Daily Digest",
                    "summary": (
                        f"Compiled {len(headline_lines)} top stories aligned with your reading feed. "
                        "Configure GEMINI_API_KEY in .env for deeper Gemini 2.5 Flash synthesis."
                    ),
                    "sections": [],
                }
            )
        # Q&A / PulseBot conversational fallback
        relevant = [l for l in lines if l.startswith(("-", "Title:", "Description:", "Content:"))][:4]
        snippet = " | ".join(relevant) if relevant else "No article context was provided."
        return (
            "Based on the available article context (local extractive mode — set GEMINI_API_KEY "
            f"for full Gemini 2.5 Flash reasoning): {snippet[:420]}"
        )

    async def _call_groq(
        self, prompt: str, system_instruction: str, expect_json: bool = False
    ) -> str:
        """Optional Groq fallback over OpenAI-compatible chat completions API."""
        url = f"{self._settings.groq_base_url.rstrip('/')}/chat/completions"
        headers = {
            "Authorization": f"Bearer {self._settings.groq_api_key.strip()}",
            "Content-Type": "application/json",
        }
        body: dict = {
            "model": self._settings.groq_model,
            "temperature": 0.3,
            "messages": [
                {"role": "system", "content": system_instruction},
                {"role": "user", "content": prompt},
            ],
        }
        if expect_json:
            body["response_format"] = {"type": "json_object"}

        client = self._http_client
        should_close = False
        if client is None:
            client = httpx.AsyncClient(timeout=self._settings.http_timeout_seconds)
            should_close = True

        try:
            response = await client.post(url, headers=headers, json=body)
        finally:
            if should_close:
                await client.aclose()

        if response.status_code >= 400:
            raise RuntimeError(f"HTTP {response.status_code}: {response.text[:300]}")

        data = response.json()
        choices = data.get("choices") or []
        if not choices:
            raise RuntimeError("Groq returned no choices.")
        content = (choices[0].get("message", {}).get("content") or "").strip()
        if not content:
            raise RuntimeError("Groq returned empty message content.")
        return content
