/* =========================================================================
   rules.js — 척도 문항 + 키워드 사전 + 판단 함수
   외부 AI API 없음. 브라우저 안에서만 도는 키워드 규칙.
   ========================================================================= */

/* 우울 영역 기준점(cut-off). 원문 확인 전까지 null 로 둔다.
   null 이면 화면에 기준점 비교 문구를 표시하지 않는다. */
var SGDS_CUTOFF = null;

var DOMAIN_META = {
  depression: { key: 'depression', label: '우울', sub: 'SGDS-K 15문항' },
  fall:       { key: 'fall',       label: '낙상', sub: 'STEADI 3문항 + 추가 요인' },
  nutrition:  { key: 'nutrition',  label: '영양', sub: '식사·체중·씹기·입맛' },
  pain:       { key: 'pain',       label: '통증·기타', sub: '통증·수면·복약' }
};

/* dir: 우울 쪽으로 판단되는 답의 방향. 'no' = 부정 답이 우울 방향(역문항).
   낙상·영양·통증 문항은 dir 을 쓰지 않는다('yes' = 해당 상태 있음). */
var ITEMS = [
  /* ---------- 우울: SGDS-K 15문항 ---------- */
  { id:'D1',  domain:'depression', core:true, label:'생활에 대체로 만족',        dir:'no',  ask:'요즘 사시는 건 어떠세요? 살 만하세요?' },
  { id:'D2',  domain:'depression', core:true, label:'활동·관심 줄어듦',          dir:'yes', ask:'예전에 하시던 일, 요즘도 하세요?' },
  { id:'D3',  domain:'depression', core:true, label:'삶이 공허함',               dir:'yes', ask:'하루가 어떻게 지나가세요?' },
  { id:'D4',  domain:'depression', core:true, label:'자주 지루함',               dir:'yes', ask:'심심할 때는 뭐 하세요?' },
  { id:'D5',  domain:'depression', core:true, label:'대부분 기분 좋음',          dir:'no',  ask:'요즘 웃을 일 좀 있으세요?' },
  { id:'D6',  domain:'depression', core:true, label:'나쁜 일이 생길까 걱정',     dir:'yes', ask:'요즘 마음 쓰이는 일 있으세요?' },
  { id:'D7',  domain:'depression', core:true, label:'대부분 행복함',             dir:'no',  ask:'요즘 마음은 편하세요?' },
  { id:'D8',  domain:'depression', core:true, label:'무력감',                    dir:'yes', ask:'혼자 하시기 힘든 일은 없으세요?' },
  { id:'D9',  domain:'depression', core:true, label:'외출보다 집에 있는 게 좋음', dir:'yes', ask:'바깥엔 자주 나가세요? 경로당은요?' },
  { id:'D10', domain:'depression', core:true, label:'기억력 문제가 더 많다고 느낌', dir:'yes', ask:'깜빡깜빡하실 때 있으세요?' },
  { id:'D11', domain:'depression', core:true, label:'살아 있는 게 기쁨',         dir:'no',  ask:'요즘 제일 좋은 때가 언제세요?' },
  { id:'D12', domain:'depression', core:true, label:'지금 내 모습이 가치 없음',  dir:'yes', ask:'요즘 내가 쓸모없다 느끼실 때 있으세요?' },
  { id:'D13', domain:'depression', core:true, label:'기운이 넘침',               dir:'no',  ask:'기운은 좀 있으세요?' },
  { id:'D14', domain:'depression', core:true, label:'희망이 없음',               dir:'yes', ask:'앞으로 하고 싶으신 거 있으세요?' },
  { id:'D15', domain:'depression', core:true, label:'남들이 나보다 나음',        dir:'yes', ask:'동네 다른 분들은 요즘 어떠세요?' },

  /* ---------- 낙상: STEADI 핵심 3문항 + 추가 요인 ---------- */
  { id:'F1', domain:'fall', core:true,  label:'지난 1년 안에 넘어진 적 있음', ask:'작년 겨울엔 안 미끄러지셨어요?' },
  { id:'F2', domain:'fall', core:true,  label:'서거나 걸을 때 휘청거림',      ask:'걸으실 때 다리는 괜찮으세요?' },
  { id:'F3', domain:'fall', core:true,  label:'넘어질까 봐 걱정됨',           ask:'마당이나 화장실 다니실 때 조심스러우세요?' },
  { id:'F4', domain:'fall', core:false, label:'(추가) 어지럼',                ask:'일어날 때 핑 돌진 않으세요?' },
  { id:'F5', domain:'fall', core:false, label:'(추가) 밤에 화장실 자주 감',   ask:'밤에 몇 번 깨세요?' },
  { id:'F6', domain:'fall', core:false, label:'(추가) 수면제·혈압약 복용',    ask:'드시는 약은 잘 챙기세요?' },

  /* ---------- 영양 ---------- */
  { id:'N1', domain:'nutrition', core:true, label:'식사량 감소', ask:'진지는 하루에 몇 번 드세요?' },
  { id:'N2', domain:'nutrition', core:true, label:'체중 감소',   ask:'옷이 좀 헐거워지진 않았어요?' },
  { id:'N3', domain:'nutrition', core:true, label:'씹기 불편',   ask:'이는 괜찮으세요? 딱딱한 것도 드세요?' },
  { id:'N4', domain:'nutrition', core:true, label:'입맛 없음',   ask:'요즘 입맛은 어떠세요?' },

  /* ---------- 통증·기타 ---------- */
  { id:'P1', domain:'pain', core:true, label:'통증 부위 (허리·무릎·어깨 등)', ask:'어디 쑤시는 데는 없으세요?' },
  { id:'P2', domain:'pain', core:true, label:'수면 문제',                      ask:'밤에 잠은 잘 오세요?' },
  { id:'P3', domain:'pain', core:true, label:'복약 누락',                      ask:'약 드시는 거 잊진 않으세요?' }
];

var ITEM_BY_ID = {};
ITEMS.forEach(function (it) { ITEM_BY_ID[it.id] = it; });

/* =========================================================================
   키워드 사전. 표준어 + 전라도 말투를 함께 넣는다.
   yes = 그 상태가 '있다'는 말 / no = '없다'는 말
   ========================================================================= */
var KEYWORDS = {
  D1:  { yes:['살 만해','살 만하','만족해','만족하','그만하면 됐','아쉬울 것 없','잘 지내'],
         no: ['살 맛이 안','살기 힘들','사는 게 힘들','고달파','고달프','죽지 못해','사는 재미가 없','팍팍해'] },
  D2:  { yes:['하던 일도 안','이제 안 해','손 놔버렸','밭일도 안','아무것도 안 하','흥미가 없','재미가 없어졌','관심이 없','다 접었'],
         no: ['여전히 해','아직도 해','계속 하고 있','텃밭 가꾸','일은 해'] },
  D3:  { yes:['하루가 어떻게 가는지','허전해','허전하','공허','적적해','적적하','쓸쓸해','쓸쓸하','사는 게 뭔','텅 빈 것 같'],
         no: ['바쁘게 지내','하루가 짧','할 일이 많'] },
  D4:  { yes:['심심해','심심하','지루해','지루하','따분','할 일이 없','시간이 안 가','멍하니 있'],
         no: ['심심하진 않','심심할 틈','바빠서'] },
  D5:  { yes:['기분 좋','웃을 일 있','즐거워','즐겁','기분은 괜찮'],
         no: ['웃을 일이 뭐','웃을 일이 없','웃을 일도 없','기분이 안 좋','우울해','우울하','울적','심란'] },
  D6:  { yes:['걱정이 돼','걱정돼','걱정이 많','마음이 쓰여','마음 쓰여','불안해','불안하','겁이 나','무슨 일 날까'],
         no: ['걱정 없','걱정은 안','마음은 놓'] },
  D7:  { yes:['마음은 편해','마음 편해','행복해','행복하','편안해','편하게 지내'],
         no: ['마음이 안 편','속이 상해','속상해','속상하','서러워','서럽','답답해','답답하'] },
  D8:  { yes:['혼자서는 못','힘에 부쳐','힘에 부치','버거워','버겁','감당이 안','내 힘으로 안','어쩔 수가 없','손이 안 가'],
         no: ['혼자서도 잘','내가 다 해','혼자 해도 돼'] },
  D9:  { yes:['안 나가','집에만 있','경로당 안 가','나가기 싫','귀찮아서 안','바깥에 안','문밖에 안','방에만 있','나갈 일이 없'],
         no: ['경로당','마실 다니','마실 나가','밭에 나가','매일 나가','장에 나가','동네 한 바퀴'] },
  D10: { yes:['깜빡','까먹','기억이 안','잊어버려','잊어불','생각이 안 나','정신이 없','헷갈려'],
         no: ['기억은 좋','또렷해','잘 기억','안 까먹'] },
  D11: { yes:['살아있는 게 좋','사는 게 좋','감사하','좋을 때가','손주 볼 때','재미있어'],
         no: ['살아 뭐 하','사는 게 뭔 재미','기쁜 일이 없','좋을 게 없'] },
  D12: { yes:['쓸모없','쓸모 없','짐이 되','민폐','소용없는 사람','필요 없는 사람','늙으면 소용','늙어서 쓸'],
         no: ['쓸모없진 않','아직 쓸만','아직 할 수 있'] },
  D13: { yes:['기운이 있','기운은 있','힘은 있','기력은 괜찮','팔팔해'],
         no: ['기운이 없','기운이 읎','기운 없','힘이 없','힘이 읎','맥을 못','축 처져','나른해','기운이 빠져'] },
  D14: { yes:['희망이 없','앞날이 깜깜','기대할 게 없','나아질 것 같지 않','더 살아 뭐','앞이 안 보여'],
         no: ['하고 싶은 거 있','가보고 싶','보고 싶어','기대돼','해보고 싶'] },
  D15: { yes:['남들은 다','나만 이렇','다들 나보다','부러워','부럽','나는 못한'],
         no: ['다들 비슷','나도 괜찮은 편'] },

  F1:  { yes:['넘어졌','자빠졌','미끄러졌','엉덩방아','굴렀','나동그라','넘어진 적 있','자빠지는'],
         no: ['안 넘어졌','넘어진 적 없','자빠진 적 없','미끄러진 적 없','넘어진 일 없'] },
  F2:  { yes:['휘청','비틀','중심을 못','다리가 풀려','주저앉','기우뚱','붙잡고 걸','다리에 힘이 없'],
         no: ['잘 걸어','다리는 괜찮','걷는 건 괜찮','멀쩡하게 걸'] },
  F3:  { yes:['넘어질까 봐','겁이 나','겁나서','무서워서','조심스러','또 넘어질','불안해서 못'],
         no: ['겁 안 나','무섭진 않','걱정 안 해'] },
  F4:  { yes:['어지러','핑 돌','핑그르','현기증','눈앞이 캄캄','아찔','어질어질'],
         no: ['안 어지러','어지럽진 않','어지러운 건 없'] },
  F5:  { yes:['밤에 깨','화장실 가','두세 번씩 깨','세 번씩 깨','오줌 누러','소변 보러','밤에 자주 깨','자다가 깨'],
         no: ['밤에 안 깨','쭉 자','아침까지 자','깨지는 않'] },
  F6:  { yes:['수면제','혈압약','당뇨약','신경안정제','약이 많','약을 여러'],
         no: ['약은 안 먹','먹는 약 없','약 없'] },

  N1:  { yes:['한 끼만','한 끼','두 끼','조금밖에 못','굶','밥을 안 먹','밥을 못','양이 줄','먹는 게 줄','먹는 양이'],
         no: ['세 끼','꼬박꼬박 먹','잘 먹','제때 먹','밥은 잘'] },
  N2:  { yes:['살이 빠졌','살이 빠지','옷이 헐거','몸무게가 줄','야위','수척','홀쭉'],
         no: ['살은 그대로','몸무게는 그대로','살이 쪘','그대로야'] },
  N3:  { yes:['이가 시원찮','이가 없','틀니','씹기 힘들','못 씹','딱딱한 건 못','질긴 건 못','잇몸이 아파','이가 아파'],
         no: ['이는 괜찮','잘 씹','딱딱한 것도 잘','이빨은 멀쩡'] },
  N4:  { yes:['입맛이 없','입맛이 읎','입맛 없','밥맛이 없','밥맛 없','밥이 안 넘어가','먹기 싫','입에 안 당','당기질 않'],
         no: ['입맛 좋','입맛도 좋','입맛은 좋','맛있게 먹'] },

  P1:  { yes:['쑤셔','쑤시','결려','결리','아파','아프','저려','저리','시큰','욱신','뻐근','당겨서'],
         no: ['안 아파','안 아프','아픈 데 없','아픈 데는 없','아프진 않','쑤시는 데 없','성한 데','멀쩡해'] },
  P2:  { yes:['잠이 안 와','잠을 못','잠이 안','밤새','뒤척','선잠','새벽에 깨','잠을 설쳐','잠이 없어'],
         no: ['잠은 잘 자','잘 자','푹 자','아침까지 자','잠은 괜찮'] },
  P3:  { yes:['약을 안 먹','약 안 먹','깜빡하고 약','약을 빼먹','빼먹','거르','약 먹는 걸 잊','안 챙겨'],
         no: ['약은 잘 챙겨','꼬박꼬박 먹','빠뜨리지 않','약은 잘 먹'] }
};

/* ----------------------------------------------------------------------
   약한 키워드: 그 말 하나만으로는 단정하기 어려운 것들.
   "아파" 한 마디로 통증 신호를 확정하지 않는다.
   약한 것 하나만 잡히면 '약한 신호'로 두고 다음 방문 재확인 목록에 넣는다.
   강한 것 하나, 또는 약한 것 두 번이면 신호로 본다.
   ---------------------------------------------------------------------- */
var WEAK_KEYWORDS = {
  P1: ['아파', '아프', '저려', '저리', '당겨서', '결려', '결리'],
  P2: ['밤새'],
  P3: ['빼먹', '거르', '안 챙겨'],
  F3: ['겁이 나', '겁나서', '무서워서', '조심스러'],
  F5: ['화장실 가', '밤에 자주 깨'],
  F6: ['약이 많', '약을 여러'],
  N1: ['한 끼', '두 끼', '먹는 양이'],
  D4: ['심심해', '심심하'],
  D6: ['겁이 나', '불안해', '불안하'],
  D10: ['깜빡', '까먹', '헷갈려'],
  D15: ['부러워', '부럽']
};

var WEAK_SET = {};
Object.keys(WEAK_KEYWORDS).forEach(function (id) {
  WEAK_SET[id] = {};
  WEAK_KEYWORDS[id].forEach(function (k) { WEAK_SET[id][k] = 1; });
});

function keywordWeight(itemId, keyword) {
  return (WEAK_SET[itemId] && WEAK_SET[itemId][keyword]) ? 1 : 2;
}

/* ----------------------------------------------------------------------
   방문자가 바로 앞에 던진 질문을 알아본다.
   어르신이 "응", "아니" 처럼 짧게만 답해도 어느 문항 이야기인지 알 수 있다.

   affirm: 그 질문에 '긍정'으로 답했을 때 문항의 답이 무엇이 되는가.
   한국어는 부정 의문문에 "응" 하면 '그렇지 않다'는 뜻이 되므로,
   같은 문항이라도 묻는 말에 따라 affirm 이 뒤집힌다. 그래서 둘 다 적어 둔다.
   (겹치면 더 긴 쪽이 이긴다)
   ---------------------------------------------------------------------- */
var ASK_HINTS = [
  { ph: '살 만하세',          itemId: 'D1',  affirm: 'yes' },
  { ph: '요즘도 하세',        itemId: 'D2',  affirm: 'no'  },
  { ph: '예전에 하시던',      itemId: 'D2',  affirm: 'no'  },
  { ph: '웃을 일',            itemId: 'D5',  affirm: 'yes' },
  { ph: '마음 쓰이는 일',     itemId: 'D6',  affirm: 'yes' },
  { ph: '걱정되는 일',        itemId: 'D6',  affirm: 'yes' },
  { ph: '마음은 편하',        itemId: 'D7',  affirm: 'yes' },
  { ph: '혼자 하시기 힘든 일은 없', itemId: 'D8', affirm: 'no' },
  { ph: '혼자 하시기 힘든',   itemId: 'D8',  affirm: 'yes' },
  { ph: '자주 나가세',        itemId: 'D9',  affirm: 'no'  },
  { ph: '바깥엔 자주',        itemId: 'D9',  affirm: 'no'  },
  { ph: '경로당은요',         itemId: 'D9',  affirm: 'no'  },
  { ph: '깜빡깜빡하실 때',    itemId: 'D10', affirm: 'yes' },
  { ph: '쓸모없다 느끼',      itemId: 'D12', affirm: 'yes' },
  { ph: '기운은 좀 있',       itemId: 'D13', affirm: 'yes' },
  { ph: '하고 싶으신 거 있',  itemId: 'D14', affirm: 'no'  },

  { ph: '안 미끄러지',        itemId: 'F1',  affirm: 'no'  },
  { ph: '미끄러지',           itemId: 'F1',  affirm: 'yes' },
  { ph: '안 넘어지',          itemId: 'F1',  affirm: 'no'  },
  { ph: '넘어지신 적',        itemId: 'F1',  affirm: 'yes' },
  { ph: '넘어진 적',          itemId: 'F1',  affirm: 'yes' },
  { ph: '다리는 괜찮',        itemId: 'F2',  affirm: 'no'  },
  { ph: '휘청거리진 않',      itemId: 'F2',  affirm: 'no'  },
  { ph: '조심스러우세',       itemId: 'F3',  affirm: 'yes' },
  { ph: '넘어질까 봐',        itemId: 'F3',  affirm: 'yes' },
  { ph: '핑 돌진 않',         itemId: 'F4',  affirm: 'no'  },
  { ph: '어지럽진 않',        itemId: 'F4',  affirm: 'no'  },
  { ph: '어지러우세',         itemId: 'F4',  affirm: 'yes' },

  { ph: '헐거워지진 않',      itemId: 'N2',  affirm: 'no'  },
  { ph: '헐거워',             itemId: 'N2',  affirm: 'yes' },
  { ph: '이는 괜찮',          itemId: 'N3',  affirm: 'no'  },
  { ph: '딱딱한 것도 드세',   itemId: 'N3',  affirm: 'no'  },

  { ph: '쑤시는 데는 없',     itemId: 'P1',  affirm: 'no'  },
  { ph: '쑤시는 데 없',       itemId: 'P1',  affirm: 'no'  },
  { ph: '아픈 데는 없',       itemId: 'P1',  affirm: 'no'  },
  { ph: '어디 아프신',        itemId: 'P1',  affirm: 'yes' },
  { ph: '잠은 잘 오세',       itemId: 'P2',  affirm: 'no'  },
  { ph: '잠은 잘 주무',       itemId: 'P2',  affirm: 'no'  },
  { ph: '잊진 않으세',        itemId: 'P3',  affirm: 'no'  },
  { ph: '약은 잘 챙기',       itemId: 'P3',  affirm: 'no'  },
  { ph: '약은 잘 챙겨',       itemId: 'P3',  affirm: 'no'  },
  { ph: '약 잘 드시',         itemId: 'P3',  affirm: 'no'  },
  { ph: '일어날 때 어지',     itemId: 'F4',  affirm: 'yes' },
  { ph: '진지는 잘 드시',     itemId: 'N1',  affirm: 'no'  },
  { ph: '입맛은 어떠',        itemId: 'N4',  affirm: null  }
];

/* 짧은 맞장구·부인. 짧은 발화의 맨 앞에 올 때만 쓴다. */
var AFFIRM_TOKENS = ['응','어어','예','네','그려','그래','그럼','그렇지','맞어','맞아','그제',
                     '하믄','암만','있지','있어','그랬지','그랬어','그러지','그라제'];
var DENY_TOKENS   = ['아니','아녀','아뇨','아니여','없어','없제','없지','안 그려','그런 적 없',
                     '괜찮아','괜찮어','멀쩡','아닌데','글쎄'];

/* 회피성 답변. 문항의 답을 바꾸지 않고 '재확인 필요'에만 넣는다. */
var AVOID_WORDS = ['몰라', '됐어', '그냥 그려', '괜찮어 괜찮어', '그런 거 없어', '뭘 그런 걸 물어',
                   '글쎄', '말해 뭐 해', '묻지 마'];

/* 즉시 경보 (위험 표현) */
var ALERT_WORDS = ['죽고 싶', '살기 싫', '죽어야', '없어지고 싶', '사는 게 뭔 의미'];

var ALERT_MESSAGE = '위험 표현이 확인되었습니다. 담당 간호사에게 즉시 공유하고, 필요하면 자살예방상담전화 109로 연계하세요.';

/* 통증 부위 사전 (긴 것부터 — 손목/발목이 목보다 먼저) */
var PAIN_SITES = ['손목','발목','무릎','허리','어깨','머리','다리','가슴','엉덩이','골반','팔','목','등'];

/* 부정 토큰: 키워드 안에 이게 들어 있으면 문맥 뒤집기를 건너뛴다 */
var NEG_TOKENS = ['안','없','읎','못','않','아니'];

/* =========================================================================
   정규화: 공백·문장부호를 없앤 문자열과, 원문 인덱스 대응표를 만든다
   ========================================================================= */
function normalize(text) {
  var chars = [], map = [];
  for (var i = 0; i < text.length; i++) {
    var ch = text[i];
    if (/[\s.,!?~·…'"“”‘’()\-]/.test(ch)) continue;
    chars.push(ch);
    map.push(i);
  }
  return { s: chars.join(''), map: map };
}

function normKeyword(kw) {
  return kw.replace(/[\s.,!?~·…'"“”‘’()\-]/g, '');
}

function findAll(haystack, needle) {
  var out = [], from = 0, i;
  if (!needle) return out;
  while ((i = haystack.indexOf(needle, from)) !== -1) {
    out.push({ start: i, end: i + needle.length });
    from = i + 1;
  }
  return out;
}

function containsNegToken(kw) {
  for (var i = 0; i < NEG_TOKENS.length; i++) {
    if (kw.indexOf(NEG_TOKENS[i]) !== -1) return true;
  }
  return false;
}

function hasNegAround(norm, start, end) {
  /* 앞쪽 부정(안·못)은 바로 앞 한 글자만 본다.
     4글자씩 보면 앞 문장의 '안'까지 끌어와 엉뚱하게 뒤집힌다.
     (예: '경로당 안 가. 집에만 있어.' 의 '집에만 있') */
  var prev  = start > 0 ? norm[start - 1] : '';
  var after = norm.slice(end, end + 3);
  if (prev === '안' || prev === '못') return true;
  if (/없|읎|않|아니/.test(after)) return true;
  return false;
}

/* =========================================================================
   analyzeUtterance(text)
   → [{ itemId, domain, answer:'yes'|'no', evidence, keyword, range:[s,e] }]
   어르신 발화 1개만 넣는다. 방문자 발화는 호출하지 않는다.
   ========================================================================= */
function analyzeUtterance(text) {
  if (!text || !text.trim()) return [];
  var n = normalize(text);
  var norm = n.s;
  var results = [];

  Object.keys(KEYWORDS).forEach(function (itemId) {
    var dict = KEYWORDS[itemId];
    var matches = [];

    ['yes', 'no'].forEach(function (pol) {
      (dict[pol] || []).forEach(function (kw) {
        var nk = normKeyword(kw);
        findAll(norm, nk).forEach(function (m) {
          matches.push({ polarity: pol, keyword: kw, nk: nk, start: m.start, end: m.end, len: nk.length });
        });
      });
    });

    if (!matches.length) return;

    /* 겹치는 매치는 더 긴 키워드가 이긴다. 길이가 같으면 'no' 가 이긴다.
       예) '경로당 안 가'(5) > '경로당'(3)  /  '안 아파'(3) > '아파'(2) */
    var kept = matches.filter(function (a) {
      return !matches.some(function (b) {
        if (a === b) return false;
        var overlap = a.start < b.end && b.start < a.end;
        if (!overlap) return false;
        if (b.len > a.len) return true;
        if (b.len === a.len && b.polarity === 'no' && a.polarity === 'yes') return true;
        return false;
      });
    });
    if (!kept.length) return;

    /* 단순 부정 처리: 키워드 자체에 부정어가 없고, 앞뒤에 안/없/괜찮 이 붙으면 뒤집는다 */
    kept.forEach(function (m) {
      m.answer = m.polarity;
      if (m.polarity === 'yes' && !containsNegToken(m.nk) && hasNegAround(norm, m.start, m.end)) {
        m.answer = 'no';
        m.flipped = true;
      }
    });

    /* 답은 가장 뒤쪽(= 가장 최근) 매치로 정한다.
       예) "아팠는데 지금은 안 아파" → 'no'
       대표 키워드는 그 답을 뒷받침하는 것 중 가장 센 것으로 고른다.
       예) "허리가 쑤시고 무릎도 아파" → 약한 '아파' 가 아니라 센 '쑤시' 가 대표 */
    kept.sort(function (a, b) { return (a.start - b.start) || (a.len - b.len); });
    var finalAnswer = kept[kept.length - 1].answer;
    var same = kept.filter(function (m) { return m.answer === finalAnswer; });
    var rep = same[same.length - 1];
    same.forEach(function (m) {
      if (keywordWeight(itemId, m.keyword) > keywordWeight(itemId, rep.keyword)) rep = m;
    });

    results.push({
      itemId: itemId,
      domain: ITEM_BY_ID[itemId] ? ITEM_BY_ID[itemId].domain : null,
      answer: rep.answer,
      evidence: text,
      keyword: rep.keyword,
      flipped: !!rep.flipped,
      /* 한 발화 안에서 같은 답을 받치는 근거가 여럿이면 합쳐서 본다.
         "겁이 나서 조심스러워" 처럼 약한 말이 둘이면 센 말 하나만큼으로 친다. (최대 2) */
      weight: Math.min(2, same.reduce(function (a, m) {
        return a + keywordWeight(itemId, m.keyword);
      }, 0)),
      support: same.length,
      source: 'keyword',
      range: [ n.map[rep.start], n.map[rep.end - 1] + 1 ]
    });
  });

  return results;
}

/* ----------------------------------------------------------------------
   방문자 발화에서 "지금 어느 문항을 묻고 있나"를 알아낸다.
   겹치는 힌트는 더 긴 쪽이 이긴다. 한 질문에서 최대 2문항까지 본다.
   ---------------------------------------------------------------------- */
function detectQuestion(text) {
  if (!text) return [];
  var norm = normalize(text).s;
  var hits = [];
  ASK_HINTS.forEach(function (h) {
    var m = hintRegex(h.ph).exec(norm);
    if (!m) return;
    hits.push({ itemId: h.itemId, affirm: h.affirm,
                start: m.index, end: m.index + m[0].length,
                len: normKeyword(h.ph).length });
  });
  /* 겹치면 긴 것만 남긴다 */
  var kept = hits.filter(function (a) {
    return !hits.some(function (b) {
      return b !== a && a.start < b.end && b.start < a.end && b.len > a.len;
    });
  });
  /* 한 문항에 하나씩만 */
  var seen = {}, out = [];
  kept.sort(function (a, b) { return b.len - a.len; });
  kept.forEach(function (h) {
    if (seen[h.itemId]) return;
    seen[h.itemId] = 1;
    out.push({ itemId: h.itemId, affirm: h.affirm });
  });
  return out.slice(0, 2);
}

/* 사람마다 말을 조금씩 다르게 묻는다.
   "마음은 편하세요?" 와 "마음은 좀 편하세요?" 를 같은 질문으로 본다.
   힌트의 띄어쓰기 자리마다 짧은 말 두 글자까지 끼어들 수 있게 한다. */
var hintCache = {};
function hintRegex(ph) {
  if (hintCache[ph]) return hintCache[ph];
  var parts = ph.split(/\s+/).map(function (w) {
    return normKeyword(w).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  });
  var re = new RegExp(parts.join('.{0,2}'));
  hintCache[ph] = re;
  return re;
}

/* 회피성 답변인가 */
function isAvoidant(text, pauseSec) {
  if (!text) return false;
  var norm = normalize(text).s;
  /* 짧게 끊어 답했을 때만 회피로 본다.
     "하루가 어떻게 가는지도 몰라" 처럼 이야기 속의 '몰라'는 회피가 아니다. */
  if (norm.length <= 12) {
    for (var i = 0; i < AVOID_WORDS.length; i++) {
      if (norm.indexOf(normKeyword(AVOID_WORDS[i])) !== -1) return true;
    }
  }
  /* 네 글자 이하로 짧게, 뜸들임 없이 바로 끊어 답한 경우.
     뜸을 재지 못했으면(직접 적어 넣은 경우 등) 길이만으로 회피라고 보지 않는다.
     "응" 한 마디는 앞 질문에 비춰 뜻을 읽어야지, 회피로 묻어 버리면 안 된다. */
  if (norm.length <= 4 && pauseSec != null && pauseSec < 0.6) return true;
  return false;
}

/* 짧은 맞장구/부인인가. 맞으면 'affirm' 또는 'deny' 를 돌려준다. */
function shortAnswerKind(text) {
  if (!text) return null;
  var norm = normalize(text).s;
  if (norm.length > 14) return null;         /* 길면 본문 키워드로 판단한다 */
  function startsWithAny(list) {
    for (var i = 0; i < list.length; i++) {
      if (norm.indexOf(normKeyword(list[i])) === 0) return list[i];
    }
    return null;
  }
  if (startsWithAny(DENY_TOKENS))   return 'deny';    /* 부인을 먼저 본다 */
  if (startsWithAny(AFFIRM_TOKENS)) return 'affirm';
  return null;
}

/* ----------------------------------------------------------------------
   한 차례(turn) 를 통째로 본다. 발화 한 줄만이 아니라
   바로 앞에 방문자가 무엇을 물었는지, 뜸을 얼마나 들였는지까지 함께 본다.

   ctx = { pending: [{itemId, affirm}], pauseSec: 1.2 }
   → { signals: [...], avoid: bool, recheck: ['D7'] }
   ---------------------------------------------------------------------- */
function analyzeTurn(text, ctx) {
  ctx = ctx || {};
  var pending = ctx.pending || [];
  var signals = analyzeUtterance(text);
  var recheck = [];

  var avoid = isAvoidant(text, ctx.pauseSec);
  if (avoid) {
    /* 회피성 답변은 답을 바꾸지 않는다. 다음 방문 때 다시 묻도록 표시만 한다. */
    pending.forEach(function (q) { if (recheck.indexOf(q.itemId) === -1) recheck.push(q.itemId); });
    return { signals: signals, avoid: true, recheck: recheck };
  }

  /* 짧게 "응"/"아니" 로만 답했을 때, 바로 앞 질문에 비춰 뜻을 읽는다.
     짧은 답은 뜻이 흐릿하므로 약한 신호(weight 1)로만 쌓는다. */
  var kind = shortAnswerKind(text);
  if (kind && pending.length) {
    var already = {};
    signals.forEach(function (sg) { already[sg.itemId] = 1; });
    pending.forEach(function (q) {
      if (already[q.itemId]) return;
      if (!q.affirm) return;                         /* 예/아니오 질문이 아니면 건너뛴다 */
      var ans = (kind === 'affirm')
        ? q.affirm
        : (q.affirm === 'yes' ? 'no' : 'yes');
      signals.push({
        itemId: q.itemId,
        domain: ITEM_BY_ID[q.itemId] ? ITEM_BY_ID[q.itemId].domain : null,
        answer: ans,
        evidence: text,
        keyword: (kind === 'affirm' ? '짧은 긍정' : '짧은 부정'),
        flipped: false,
        weight: 1,
        source: 'answer',
        askedItem: q.itemId,
        range: null
      });
    });
  }

  return { signals: signals, avoid: false, recheck: recheck };
}

/* 위험 표현 확인 */
function findAlertWords(text) {
  if (!text) return [];
  var norm = normalize(text).s;
  return ALERT_WORDS.filter(function (w) {
    return norm.indexOf(normKeyword(w)) !== -1;
  });
}

/* 통증 부위 추출 — P1 신호가 'yes' 일 때만 부른다 */
function extractPainSites(text) {
  var norm = normalize(text).s;
  var hits = [];
  PAIN_SITES.forEach(function (site) {          /* 긴 이름부터 — 손목 처리 후 '목' 재검출 막기 */
    if (!site) return;
    var at = norm.indexOf(site);
    if (at === -1) return;
    hits.push({ site: site, at: at });
    norm = norm.split(site).join('·'.repeat(site.length));
  });
  hits.sort(function (a, b) { return a.at - b.at; });   /* 말한 순서대로 */
  return hits.map(function (h) { return h.site; });
}

/* 우울 방향인지 판단: 문항의 dir 과 answer 가 같으면 우울 방향 */
function isDepressive(itemId, answer) {
  var it = ITEM_BY_ID[itemId];
  if (!it || it.domain !== 'depression' || !it.dir) return false;
  return it.dir === answer;
}

/* 근거 문장에서 키워드 부분을 굵게 만든 HTML 조각.
   range 는 [시작,끝] 하나여도 되고, 여러 개를 배열로 넘겨도 된다. */
function evidenceHTML(text, range) {
  function esc(s) {
    return String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
  }
  if (!range) return esc(text);
  var ranges = (typeof range[0] === 'number') ? [range] : range;
  ranges = ranges.filter(Boolean).slice().sort(function (a, b) { return a[0] - b[0]; });

  var out = '', cur = 0;
  ranges.forEach(function (r) {
    var a = Math.max(r[0], cur), b = r[1];
    if (b <= cur) return;                      /* 겹치면 건너뛴다 */
    out += esc(text.slice(cur, a)) + '<b>' + esc(text.slice(a, b)) + '</b>';
    cur = b;
  });
  return out + esc(text.slice(cur));
}

window.RULES = {
  SGDS_CUTOFF: SGDS_CUTOFF,
  WEAK_KEYWORDS: WEAK_KEYWORDS,
  ASK_HINTS: ASK_HINTS,
  AVOID_WORDS: AVOID_WORDS,
  keywordWeight: keywordWeight,
  detectQuestion: detectQuestion,
  isAvoidant: isAvoidant,
  shortAnswerKind: shortAnswerKind,
  analyzeTurn: analyzeTurn,
  DOMAIN_META: DOMAIN_META,
  ITEMS: ITEMS,
  ITEM_BY_ID: ITEM_BY_ID,
  KEYWORDS: KEYWORDS,
  ALERT_WORDS: ALERT_WORDS,
  ALERT_MESSAGE: ALERT_MESSAGE,
  analyzeUtterance: analyzeUtterance,
  findAlertWords: findAlertWords,
  extractPainSites: extractPainSites,
  isDepressive: isDepressive,
  evidenceHTML: evidenceHTML
};
