"""AI 질문 답변: 사이트가 질문을 저장하면 이 파일을 질문 번호와 함께 실행합니다.

    .venv/bin/python answer.py <질문 번호>
    .venv/bin/python answer.py --check      # Claude API 키가 맞는지만 확인 (결과를 한 줄 JSON으로 출력)

1. 데이터베이스(questions 표)에서 질문과 함께 저장된 로트 데이터를 읽고
2. 로컬 모델(이 PC의 Ollama) 또는 Claude API에 물어서
3. 답(또는 오류)을 같은 줄에 적습니다. 사이트 화면은 몇 초마다 확인해서 답을 보여 줍니다.

어느 쪽에 물을지는 사이트가 환경 변수로 알려 줍니다 (관리자가 「AI 설정」에서 고름).
    AI_ENGINE        local | claude  (알려 주지 않으면 claude: 예전 사이트와 같게)
    AI_LOCAL_MODEL   Ollama 모델 이름 (기본 gemma4:26b)
    AI_LOCAL_THINK   1이면 생각한 뒤 답함 (느리지만 더 정확)
    OLLAMA_URL       기본 http://127.0.0.1:11434 (이 PC 안에서만 접속)
Claude API 키는 관리자가 넣고 데이터베이스에 암호화해서 저장됩니다.
사이트가 Claude를 쓸 때만 풀어서 ANTHROPIC_API_KEY 로 넘겨 줍니다 (파일에 키를 두지 않음).
데이터베이스 파일은 사이트가 KIMCHI_DB 로 알려 주고, 없으면 ../data/kimchi.db 를 씁니다.
"""

import json
import os
import socket
import sqlite3
import sys
import time
import urllib.error
import urllib.request
from pathlib import Path

HERE = Path(__file__).resolve().parent
MODEL = "claude-opus-5-5"

ENGINE = os.environ.get("AI_ENGINE", "claude")
LOCAL_MODEL = os.environ.get("AI_LOCAL_MODEL", "gemma4:26b")
LOCAL_THINK = os.environ.get("AI_LOCAL_THINK", "1") == "1"
OLLAMA_URL = os.environ.get("OLLAMA_URL", "http://127.0.0.1:11434").rstrip("/")
LOCAL_TIMEOUT_S = 900  # 생각하는 모델은 길면 3분 넘게 걸리고, 질문이 몰리면 차례를 기다림

SYSTEM = """당신은 수출 김치의 숙성과 출하를 관리하는 「김치 숙성 관제」 사이트의 도우미입니다.
질문하는 사람은 공장과 물류를 맡은 관리자입니다.

- 함께 주는 <데이터>만 근거로 한국어로 답하세요. 데이터에 없는 수치나 사실은 만들지 말고, 데이터로 알 수 없으면 그렇다고 말하세요.
- pH는 센서 온도 기록으로 계산한 추정값이고, 적숙 범위는 pH 4.3~4.5입니다. 4.3보다 낮으면 과숙, 4.5보다 높으면 덜 익음입니다.
- 출하를 앞당기거나 보류하는 판단을 물으면, 데이터에 있는 근거를 들어 권하는 쪽을 먼저 말하세요. 이미 출하된 로트는 출하 일정을 바꿀 수 없습니다.
- 판매 순서를 물으면 <데이터>의 '판매 순서'를 그대로 따르세요.
- 답은 짧은 문단과 '-'로 시작하는 목록으로 쓰고, 마크다운(제목, 표, **굵게**)은 쓰지 마세요."""


class AnswerError(Exception):
    """화면에 그대로 보여 줄 오류 문장"""


def now_ms() -> int:
    return int(time.time() * 1000)


def db_path() -> str:
    return os.environ.get("KIMCHI_DB") or str(HERE.parent / "data" / "kimchi.db")


def finish(con: sqlite3.Connection, qid: int, **fields) -> None:
    fields["answered_at"] = now_ms()
    cols = ", ".join(f"{k} = ?" for k in fields)
    con.execute(f"UPDATE questions SET {cols} WHERE id = ?", (*fields.values(), qid))
    con.commit()


def user_message(question: str, context: str) -> str:
    return f"<데이터>\n{context}\n</데이터>\n\n질문: {question}"


def clean(text: str) -> str:
    # 사이트 화면은 마크다운을 그리지 않아서 ** 가 그대로 보여요
    return text.replace("**", "").strip()


def ask_local(question: str, context: str):
    """이 PC의 Ollama에 묻습니다. (답, 모델 이름, 보낸 토큰, 받은 토큰)을 돌려줍니다."""
    body = {
        "model": LOCAL_MODEL,
        "stream": False,
        "think": LOCAL_THINK,
        "keep_alive": "24h",  # 다음 질문 때 모델을 다시 올리지 않도록 하루 동안 메모리에 둠
        "options": {"num_ctx": 16384},  # 기본 길이로는 데이터나 생각이 잘려요
        "messages": [
            {"role": "system", "content": SYSTEM},
            {"role": "user", "content": user_message(question, context)},
        ],
    }
    req = urllib.request.Request(f"{OLLAMA_URL}/api/chat", data=json.dumps(body).encode(),
                                 headers={"Content-Type": "application/json"})
    try:
        with urllib.request.urlopen(req, timeout=LOCAL_TIMEOUT_S) as r:
            res = json.load(r)
    except urllib.error.HTTPError as e:
        if e.code == 404:
            raise AnswerError(f"서버에 로컬 모델({LOCAL_MODEL})이 없어요. 서버 PC에서 'ollama pull {LOCAL_MODEL}'로 받아야 해요.")
        raise AnswerError(f"로컬 AI 오류 ({e.code}). 잠시 뒤 다시 물어보세요.")
    except (socket.timeout, TimeoutError):
        raise AnswerError(f"로컬 AI가 {LOCAL_TIMEOUT_S // 60}분 안에 답하지 못했어요. 질문을 좁혀서 다시 물어보세요.")
    except urllib.error.URLError as e:
        if isinstance(e.reason, (socket.timeout, TimeoutError)):
            raise AnswerError(f"로컬 AI가 {LOCAL_TIMEOUT_S // 60}분 안에 답하지 못했어요. 질문을 좁혀서 다시 물어보세요.")
        raise AnswerError("로컬 AI 서버(Ollama)가 꺼져 있어요. 서버 PC에서 Ollama를 켜야 해요.")

    text = clean(res.get("message", {}).get("content") or "")
    if res.get("done_reason") == "length":
        if not text:
            raise AnswerError("생각이 너무 길어져서 답을 쓰기 전에 끊겼어요. 질문을 좁혀서 다시 물어보세요.")
        text += "\n\n(답이 길어서 끝이 잘렸어요.)"
    return text, res.get("model", LOCAL_MODEL), res.get("prompt_eval_count"), res.get("eval_count")


def ask_claude(question: str, context: str):
    """Claude API에 묻습니다. (답, 모델 이름, 보낸 토큰, 받은 토큰)을 돌려줍니다."""
    if not os.environ.get("ANTHROPIC_API_KEY"):
        raise AnswerError("Claude API 키가 아직 설정되지 않았어요. 관리자가 「AI 설정」에서 키를 넣어야 해요.")
    try:
        import anthropic
    except ImportError:
        raise AnswerError("파이썬 anthropic 라이브러리가 없어요. ai_worker/.venv 를 다시 만들어 주세요.")

    client = anthropic.Anthropic()
    try:
        # 안전 문제로 거절되면 같은 요청을 다른 모델이 이어서 답하도록 서버 쪽 대체 모델을 켭니다.
        response = client.beta.messages.create(
            model=MODEL,
            max_tokens=16000,
            betas=["server-side-fallback-2026-07-01"],
            fallbacks="default",
            output_config={"effort": "medium"},
            system=SYSTEM,
            messages=[{"role": "user", "content": user_message(question, context)}],
        )
    except anthropic.AuthenticationError:
        raise AnswerError("Claude API 키가 맞지 않아요. 관리자가 「AI 설정」에서 키를 다시 넣어야 해요.")
    except anthropic.PermissionDeniedError:
        raise AnswerError("이 API 키로는 이 모델을 쓸 수 없어요.")
    except anthropic.RateLimitError:
        raise AnswerError("Claude API 사용량 한도에 걸렸어요. 잠시 뒤 다시 물어보세요.")
    except anthropic.APIStatusError as e:
        raise AnswerError(f"Claude API 오류 ({e.status_code}). 잠시 뒤 다시 물어보세요.")
    except anthropic.APIConnectionError:
        raise AnswerError("Claude API에 연결하지 못했어요. 서버 PC의 인터넷 연결을 확인하세요.")

    usage = response.usage
    if response.stop_reason == "refusal":
        return None, response.model, usage.input_tokens, usage.output_tokens
    text = clean("\n".join(b.text for b in response.content if b.type == "text"))
    return text, response.model, usage.input_tokens, usage.output_tokens


def check_key() -> int:
    """Claude API 키로 모델 정보를 한 번 읽어 봅니다 (요금이 들지 않는 요청)."""
    def out(ok: bool, message: str) -> int:
        print(json.dumps({"ok": ok, "message": message}, ensure_ascii=False))
        return 0 if ok else 1

    if not os.environ.get("ANTHROPIC_API_KEY"):
        return out(False, "API 키가 없어요.")
    try:
        import anthropic
    except ImportError:
        return out(False, "파이썬 anthropic 라이브러리가 없어요.")
    try:
        model = anthropic.Anthropic(max_retries=1, timeout=20.0).models.retrieve(MODEL)
    except anthropic.AuthenticationError:
        return out(False, "API 키가 맞지 않아요.")
    except anthropic.PermissionDeniedError:
        return out(False, "이 API 키로는 이 모델을 쓸 수 없어요.")
    except anthropic.NotFoundError:
        return out(False, f"{MODEL} 모델을 찾지 못했어요.")
    except anthropic.RateLimitError:
        return out(False, "사용량 한도에 걸렸어요. 잠시 뒤 다시 확인하세요.")
    except anthropic.APIStatusError as e:
        return out(False, f"Claude API 오류 ({e.status_code}).")
    except anthropic.APIConnectionError:
        return out(False, "Claude API에 연결하지 못했어요. 서버 PC의 인터넷 연결을 확인하세요.")
    return out(True, f"연결됐어요. {model.display_name}을 쓸 수 있어요.")


def main() -> int:
    if len(sys.argv) == 2 and sys.argv[1] == "--check":
        return check_key()
    if len(sys.argv) != 2 or not sys.argv[1].isdigit():
        print("사용법: python answer.py <질문 번호> | --check", file=sys.stderr)
        return 2
    qid = int(sys.argv[1])

    con = sqlite3.connect(db_path(), timeout=15)
    con.execute("PRAGMA busy_timeout = 15000")
    # 같은 질문을 두 번 처리하지 않도록, 대기 중인 질문만 '답변 중'으로 바꾸고 가져갑니다.
    claimed = con.execute(
        "UPDATE questions SET status = 'answering' WHERE id = ? AND status = 'pending'", (qid,)
    ).rowcount
    con.commit()
    if not claimed:
        return 0
    question, context = con.execute("SELECT question, context FROM questions WHERE id = ?", (qid,)).fetchone()

    ask = ask_local if ENGINE == "local" else ask_claude
    try:
        text, model, tok_in, tok_out = ask(question, context)
    except AnswerError as e:
        finish(con, qid, status="error", error=str(e))
        return 1
    except Exception as e:  # 예상하지 못한 오류도 화면에 남겨서 '답변 중'에 멈추지 않게 함
        finish(con, qid, status="error", error=f"답변 프로그램 오류: {type(e).__name__}")
        raise

    if text is None:
        finish(con, qid, status="error", error="이 질문에는 답할 수 없다고 했어요. 질문을 바꿔서 다시 물어보세요.",
               model=model, input_tokens=tok_in, output_tokens=tok_out)
        return 1
    finish(con, qid, status="answered", answer=text or "(빈 답변)", error=None,
           model=model, input_tokens=tok_in, output_tokens=tok_out)
    return 0


if __name__ == "__main__":
    sys.exit(main())
