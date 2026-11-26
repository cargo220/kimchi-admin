// 사용자 설명서: 화면마다 무엇을 보고 어떻게 쓰는지. (계산 방식이나 데이터 흐름은 적지 않습니다)
import type { Metadata } from "next";
import Link from "next/link";
import { isAdmin, requireSession } from "@/lib/auth";
import { RIPE_RANGE } from "@/lib/ripening";
import { TEMP_LIMIT_C } from "@/lib/sensors/constants";
import { HealthBadge, PageHeader, RipenessBadge, SectionHeader } from "@/components/status";
import { PhLegend } from "@/components/ripening-route";

export const metadata: Metadata = { title: "사용자 설명서" };

const SECTIONS = [
  { id: "start", title: "시작하기" },
  { id: "dashboard", title: "대시보드" },
  { id: "lots", title: "로트 관리" },
  { id: "alerts", title: "알림 처리" },
  { id: "calculator", title: "출하 역산기" },
  { id: "devices", title: "장치 상태" },
  { id: "accounts", title: "계정 관리" },
  { id: "trouble", title: "문제가 생겼을 때" },
] as const;

// 용어 + 설명 한 줄씩
function Terms({ items }: { items: [React.ReactNode, React.ReactNode][] }) {
  return (
    <dl className="divide-y">
      {items.map(([term, desc], i) => (
        <div key={i} className="grid gap-x-6 gap-y-1 py-3 sm:grid-cols-[10rem_minmax(0,1fr)]">
          <dt className="font-medium">{term}</dt>
          <dd className="text-pretty text-muted-foreground">{desc}</dd>
        </div>
      ))}
    </dl>
  );
}

function Section({ id, title, children }: { id: (typeof SECTIONS)[number]["id"]; title: string; children: React.ReactNode }) {
  return (
    <section id={id} className="scroll-mt-20 space-y-4">
      <SectionHeader title={title} />
      <div className="space-y-5 text-sm leading-relaxed">{children}</div>
    </section>
  );
}

const b = (text: string) => <b className="font-medium text-foreground">{text}</b>;

export default async function GuidePage() {
  const admin = isAdmin(await requireSession());

  return (
    <div className="space-y-8">
      <PageHeader title="사용자 설명서" description="화면마다 무엇을 보고 어떻게 쓰는지 정리했어요." />

      <div className="grid gap-x-12 gap-y-8 lg:grid-cols-[10rem_minmax(0,1fr)]">
        <nav aria-label="설명서 목차" className="lg:sticky lg:top-20 lg:self-start">
          <ol className="flex flex-wrap gap-x-4 gap-y-2 text-sm lg:flex-col">
            {SECTIONS.map((s) => (
              <li key={s.id}>
                <a href={`#${s.id}`} className="text-muted-foreground hover:text-foreground hover:underline">{s.title}</a>
              </li>
            ))}
          </ol>
        </nav>

        <div className="max-w-[72ch] space-y-14">
          <Section id="start" title="시작하기">
            <Terms
              items={[
                ["로그인", "관리자에게 받은 아이디와 비밀번호로 들어가요. 1분 안에 다섯 번 넘게 틀리면 1분 뒤에 다시 시도하세요."],
                ["메뉴", "왼쪽 메뉴로 화면을 옮겨요. 위쪽 막대의 왼쪽 버튼으로 메뉴를 접고 펼 수 있어요."],
                ["밝은 화면·어두운 화면", "오른쪽 위 버튼으로 바꿔요."],
                ["로그아웃", <>왼쪽 아래 이름을 누르고 {b("로그아웃")}을 고르세요.</>],
                ["역할", <>{b("관리자")}는 모든 화면을 쓰고, {b("사용자")}는 계정 관리만 빼고 모두 써요.</>],
              ]}
            />
          </Section>

          <Section id="dashboard" title="대시보드">
            <p>지금 챙겨야 할 로트와 알림을 한 화면에서 봐요.</p>
            <Terms
              items={[
                ["맨 위 숫자", "진행 중 로트, 처리할 알림, 적숙을 벗어날 로트, 2시간 넘게 끊긴 장치 수예요. 숫자를 누르면 그 화면으로 가요."],
                ["숙성 항로", "로트마다 한 줄씩, 운송 어디쯤에 있고 소비할 때 얼마나 익어 있을지 보여 줘요. 과숙 위험인 로트가 맨 위에 와요. 줄을 누르면 로트 상세로 가요."],
                ["위 막대 (운송 구간)", "공장 숙성부터 현지 소비까지의 구간이에요. 진한 부분은 지난 구간이고, 세로 눈금이 지금 위치예요."],
                ["아래 띠 (pH)", <>빈 점이 지금 pH, 색 점이 소비할 때 예상 pH예요. 테두리 친 칸이 적숙 범위({RIPE_RANGE.min}~{RIPE_RANGE.max})예요.</>],
                ["처리할 알림", "아직 결정하지 않은 알림을 최근 순서로 다섯 개까지 보여 줘요."],
                ["실시간 센서", "센서마다 지금 온도와 습도, 상태를 보여 줘요. 상태의 뜻은 아래 표를 보세요."],
                ["최근 48시간 온도", <>운송 중인 로트들의 온도 변화예요. 점선이 기준 온도({TEMP_LIMIT_C}℃)예요.</>],
              ]}
            />
            <div className="space-y-3 border-y py-4">
              <p className="font-medium">숙성 상태 색</p>
              <PhLegend />
              <div className="flex flex-wrap items-center gap-x-5 gap-y-2 text-muted-foreground">
                <span className="inline-flex items-center gap-2"><RipenessBadge status="under" /> 소비 때도 덜 익어 있어요</span>
                <span className="inline-flex items-center gap-2"><RipenessBadge status="ripe" /> 소비 때 알맞게 익어요</span>
                <span className="inline-flex items-center gap-2"><RipenessBadge status="over" /> 소비 전에 너무 익어요</span>
              </div>
            </div>
            <p className="font-medium">실시간 센서 상태</p>
            <Terms
              items={[
                ["정상", "센서 값이 잘 들어오고 있어요."],
                ["읽기 오류", "센서 값을 한 번 읽지 못했어요. 가끔 나오면 괜찮고, 계속되면 센서 배선을 확인하세요."],
                ["응답 없음", "센서 값이 끊겼어요. 라즈베리파이 전원과 센서 배선을 확인하세요."],
                ["기록 없음", "아직 연결되지 않은 센서예요."],
                ["온도가 황록색", <>기준 온도 {TEMP_LIMIT_C}℃를 넘었어요.</>],
              ]}
            />
          </Section>

          <Section id="lots" title="로트 관리">
            <Terms
              items={[
                ["찾기", "검색 칸에 로트 번호나 목적지를 넣어요."],
                ["탭", <>{b("전체")}, {b("진행 중")}, {b("pH 경고")}(적숙을 벗어날 로트), {b("완료")} 중에서 골라 봐요.</>],
                ["정렬", "열 제목을 누르면 그 기준으로 정렬돼요."],
                ["로트 상세", "줄을 누르면 열려요. 현재 pH, 소비 시점 pH, 출하 pH, 소비 예정일과 센서·운송·RFID·선박 기록을 봐요."],
              ]}
            />
            <p className="font-medium">처리 상태 바꾸기 (로트 상세 오른쪽)</p>
            <Terms
              items={[
                ["정상 진행", "계획대로 진행해요."],
                ["출하 앞당김", "덜 익었더라도 먼저 보내요."],
                ["출하 보류", "공장에 더 두거나 출하를 멈춰요."],
              ]}
            />
            <p>필요하면 메모를 남기고 {b("저장")}을 누르세요. 로트 목록의 처리 상태 열에도 바로 보여요.</p>
          </Section>

          <Section id="alerts" title="알림 처리">
            <Terms
              items={[
                ["알림 종류", <>{b("지연")}(배 도착이 늦어짐), {b("온도 이탈")}(기준 온도를 넘음), {b("숙성도")}(적숙을 벗어날 예정), {b("장치")}(신호가 끊김)이 있어요.</>],
                ["알림 내용", "알림마다 해당 로트, 소비 때 예상 pH, 할 일 안내가 붙어요."],
                ["출하 전 로트", <>{b("출하 앞당김")}, {b("출하 보류")}, {b("그대로 진행")} 중에서 골라요.</>],
                ["이미 출발한 로트", <>{b("그대로 진행")}이나 {b("현지 보관 요청")} 중에서 골라요.</>],
                ["결정한 뒤", "확인 창에서 메모를 남길 수 있어요. 결정하면 로트 처리 상태가 함께 바뀌고, 알림은 아래 「처리한 알림」으로 옮겨져 누가 언제 처리했는지 남아요."],
              ]}
            />
          </Section>

          <Section id="calculator" title="출하 역산기">
            <p>소비하는 날 원하는 pH가 되려면 언제, 어느 pH에서 출하해야 하는지 알려 줘요.</p>
            <ol className="list-decimal space-y-2 pl-5 marker:text-muted-foreground">
              <li>{b("목적지와 운송 방법")}을 골라요. 운송 구간이 기본값으로 채워져요.</li>
              <li>구간별 일수와 온도를 확인하고, 다르면 고쳐요. {b("기본값으로")}를 누르면 되돌아가요.</li>
              <li>{b("소비일 목표 pH")}({RIPE_RANGE.min}~{RIPE_RANGE.max})와 {b("공장 숙성 온도")}를 넣어요.</li>
              <li>{b("위험 평가")}에 육상 구간 온도 상승과 선박 지연 일수를 넣으면, 그 최악 조건에서의 소비 시점 pH도 함께 보여 줘요.</li>
              <li>오른쪽에서 출하할 때 맞출 pH, 담근 뒤 출하까지 일수와 출하일, 출하부터 소비까지 일수를 확인해요.</li>
              <li>{b("담금일")}과 {b("상자 수")}를 넣고 {b("이 조건으로 로트 등록")}을 누르면 새 로트가 생겨요.</li>
            </ol>
            <Terms
              items={[
                ["구간을 고쳤을 때", "고친 값은 계산에만 쓰여요. 로트는 경로의 기본 구간으로 등록돼요."],
                ["「이 조건으로는 맞출 수 없어요」", "담그자마자 보내도 도착 때 너무 익는 경우예요. 경로나 온도를 바꿔 보세요."],
              ]}
            />
          </Section>

          <Section id="devices" title="장치 상태">
            <Terms
              items={[
                [<HealthBadge key="ok" health="ok" />, "최근 15분 안에 신호가 들어왔어요."],
                [<HealthBadge key="late" health="late" />, "마지막 신호가 15분에서 2시간 사이예요."],
                [<HealthBadge key="off" health="offline" />, "2시간 넘게 신호가 없어요."],
                ["「실시간」 표시", "지금 실제로 연결해서 쓰는 센서예요."],
              ]}
            />
            <p>장치는 라즈베리파이, 센서, RFID 리더, 스캔 PC, 선박 수신으로 나눠 보여 줘요. 로트 번호를 누르면 그 로트 상세로 가요.</p>
          </Section>

          <Section id="accounts" title="계정 관리">
            <p>
              관리자 계정에서만 보이는 메뉴예요.
              {!admin && " 지금 계정은 사용자라서 메뉴에 보이지 않아요. 계정이 필요하면 관리자에게 요청하세요."}
            </p>
            <Terms
              items={[
                ["계정 만들기", <>이름, 아이디(영문·숫자 3자 이상), 역할, 처음 비밀번호(4자 이상)를 넣고 {b("계정 만들기")}를 눌러요. 사이트에서 직접 가입할 수는 없어요.</>],
                ["역할", <>{b("사용자")}는 계정 관리만 빼고 모두 쓰고, {b("관리자")}는 계정 관리까지 써요.</>],
                ["비밀번호 바꾸기", "계정 줄의 버튼으로 새 비밀번호를 정해 줘요. 비밀번호를 잊은 사람도 이렇게 다시 정해 주면 돼요."],
                ["삭제", "되돌릴 수 없어요. 지금 로그인한 계정은 지울 수 없어요."],
              ]}
            />
            {admin && <p><Link href="/accounts" className="font-medium underline underline-offset-4">계정 관리로 가기</Link></p>}
          </Section>

          <Section id="trouble" title="문제가 생겼을 때">
            <Terms
              items={[
                ["「센서 데이터베이스에 연결하지 못했어요」", "센서 값을 받는 서버가 꺼져 있을 수 있어요. 관리자에게 알려 주세요."],
                ["실시간 센서가 「응답 없음」", "라즈베리파이 전원과 센서 배선을 확인하세요."],
                ["「로그인 시도가 너무 많아요」", "1분 뒤에 다시 시도하세요."],
                ["비밀번호를 잊었을 때", "관리자에게 비밀번호를 다시 정해 달라고 요청하세요."],
              ]}
            />
          </Section>
        </div>
      </div>
    </div>
  );
}
