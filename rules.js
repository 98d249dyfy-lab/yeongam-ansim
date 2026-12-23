/* =========================================================================
   rules.js — 척도 문항 + 키워드 사전 + 판단 함수
   외부 AI API 없음. 브라우저 안에서만 도는 키워드 규칙.
   ========================================================================= */

/* 건강척도 6개. 점수는 0(가장 나쁨) ~ 100(가장 좋음). */
var SCALES = [
  { key: 'physical',  label: '신체건강',   short: '신체' },
  { key: 'nutrition', label: '영양상태',   short: '영양' },
  { key: 'mental',    label: '정신건강',   short: '정신' },
  { key: 'cognition', label: '인지기능',   short: '인지' },
  { key: 'daily',     label: '일상생활',   short: '일상' },
  { key: 'social',    label: '사회적건강', short: '사회' }
];
var DOMAIN_META = {};
SCALES.forEach(function (d) { DOMAIN_META[d.key] = d; });

/* bad: 걱정되는 쪽 답. "생활에 만족", "옷 입기를 혼자 함" 같은 문항은 '아니오'가 걱정되는 답이다. */
var ITEMS = [
  /* ---------- 신체건강: 낙상(STEADI 핵심 3문항 + 추가 요인) · 통증 · 수면 ---------- */
  { id:'F1', domain:'physical', bad:'yes', label:'지난 1년 안에 넘어진 적 있음' },
  { id:'F2', domain:'physical', bad:'yes', label:'서거나 걸을 때 휘청거림' },
  { id:'F3', domain:'physical', bad:'yes', label:'넘어질까 봐 걱정됨' },
  { id:'F4', domain:'physical', bad:'yes', label:'어지럼이 있음' },
  { id:'F5', domain:'physical', bad:'yes', label:'밤에 화장실 자주 감' },
  { id:'F6', domain:'physical', bad:'yes', label:'수면제·혈압약 복용' },
  { id:'P1', domain:'physical', bad:'yes', label:'아픈 곳 있음 (허리·무릎·어깨 등)' },
  { id:'P2', domain:'physical', bad:'yes', label:'수면 문제 있음' },

  /* ---------- 영양상태 ---------- */
  { id:'N1', domain:'nutrition', bad:'yes', label:'식사량 감소' },
  { id:'N2', domain:'nutrition', bad:'yes', label:'체중 감소' },
  { id:'N3', domain:'nutrition', bad:'yes', label:'씹기 불편' },
  { id:'N4', domain:'nutrition', bad:'yes', label:'입맛 없음' },

  /* ---------- 정신건강: SGDS-K 15문항 ---------- */
  { id:'D1',  domain:'mental', bad:'no',  label:'생활에 대체로 만족' },
  { id:'D2',  domain:'mental', bad:'yes', label:'활동·관심 줄어듦' },
  { id:'D3',  domain:'mental', bad:'yes', label:'삶이 공허함' },
  { id:'D4',  domain:'mental', bad:'yes', label:'자주 지루함' },
  { id:'D5',  domain:'mental', bad:'no',  label:'대부분 기분 좋음' },
  { id:'D6',  domain:'mental', bad:'yes', label:'나쁜 일이 생길까 걱정' },
  { id:'D7',  domain:'mental', bad:'no',  label:'대부분 행복함' },
  { id:'D8',  domain:'mental', bad:'yes', label:'무력감' },
  { id:'D9',  domain:'mental', bad:'yes', label:'외출보다 집에 있는 게 좋음' },
  { id:'D10', domain:'mental', bad:'yes', label:'기억력 문제가 더 많다고 느낌' },
  { id:'D11', domain:'mental', bad:'no',  label:'살아 있는 게 기쁨' },
  { id:'D12', domain:'mental', bad:'yes', label:'지금 내 모습이 가치 없음' },
  { id:'D13', domain:'mental', bad:'no',  label:'기운이 넘침' },
  { id:'D14', domain:'mental', bad:'yes', label:'희망이 없음' },
  { id:'D15', domain:'mental', bad:'yes', label:'남들이 나보다 나음' },

  /* ---------- 인지기능 ---------- */
  { id:'C1', domain:'cognition', bad:'no',  label:'오늘 날짜를 앎' },
  { id:'C2', domain:'cognition', bad:'no',  label:'지금 있는 곳을 앎' },
  { id:'C3', domain:'cognition', bad:'no',  label:'세 단어를 기억함' },
  { id:'C4', domain:'cognition', bad:'yes', label:'최근 일을 자주 잊음' },
  { id:'P3', domain:'cognition', bad:'yes', label:'약 먹는 것을 잊음' },

  /* ---------- 일상생활 ---------- */
  { id:'A1', domain:'daily', bad:'no', label:'옷 입기를 혼자 함' },
  { id:'A2', domain:'daily', bad:'no', label:'씻기를 혼자 함' },
  { id:'A3', domain:'daily', bad:'no', label:'화장실을 혼자 감' },
  { id:'A4', domain:'daily', bad:'no', label:'식사 준비를 혼자 함' },
  { id:'A5', domain:'daily', bad:'no', label:'장보기를 혼자 함' },
  { id:'A6', domain:'daily', bad:'no', label:'집안일을 혼자 함' },

  /* ---------- 사회적건강 ---------- */
  { id:'S1', domain:'social', bad:'no', label:'가족·친구와 자주 연락함' },
  { id:'S2', domain:'social', bad:'no', label:'경로당·외출을 자주 함' },
  { id:'S3', domain:'social', bad:'no', label:'도움 청할 사람이 있음' },
  { id:'S4', domain:'social', bad:'no', label:'이웃과 왕래함' }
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
         no: ['약은 잘 챙겨','꼬박꼬박 먹','빠뜨리지 않','약은 잘 먹'] },

  C1:  { yes:['스무사흘','이십삼일','23일','수요일이'],
         no: ['며칠인지 모르','며칠인지도 모르','며칠인지 몰','날짜를 모르','날짜는 모르','날짜를 몰','무슨 요일인지'] },
  C2:  { yes:['여기가 우리 집','여기 우리 집','우리 집이제','우리 집이지','내 집이제','내 집이지'],
         no: ['여기가 어딘','어딘지 모르','어딘지를 모르','어딘지 몰'] },
  C3:  { yes:['감나무 버스 양말','세 개 다 기억','다 기억나'],
         no: ['나머진 생각이 안','나머지는 생각이 안','하나도 생각이 안','하나도 기억이 안','단어가 생각이 안'] },
  C4:  { yes:['돌아서면 잊','금방 잊','방금 들은 것도','금방 들은 것도','아까 한 말도','자꾸 잊','자꾸 깜빡'],
         no: ['기억은 좋','잘 기억','안 잊어'] },

  A1:  { yes:['옷은 혼자','옷도 혼자','옷은 내가','옷이야 혼자','옷 입는 건 괜찮'],
         no: ['옷 입기가 힘','옷 입는 것도 힘','옷 입는 게 힘','단추를 못','옷을 못 입'] },
  A2:  { yes:['씻는 건 혼자','씻는 것도 혼자','혼자 씻','목욕도 혼자','세수는 혼자'],
         no: ['씻기가 힘','씻는 게 힘','씻는 것도 힘','목욕을 못','못 씻','머리를 못 감'] },
  A3:  { yes:['화장실은 혼자','화장실도 혼자','화장실은 내가','화장실이야 혼자'],
         no: ['화장실을 못','화장실도 못','화장실 가기가 힘','화장실 가는 것도 힘'] },
  A4:  { yes:['밥은 내가','내가 해 먹','밥도 내가','끓여 먹'],
         no: ['반찬 하기가','반찬을 못','밥하기가 힘','밥하는 게 힘','밥 차리기가','차려 먹기가'] },
  A5:  { yes:['장은 내가','장도 내가','장 보러 다니','장 보러 댕'],
         no: ['장 보러 못','장 보러는 못','장을 못','장은 못','장에 못'] },
  A6:  { yes:['청소는 내가','빨래는 내가','집안일은 내가','청소도 내가'],
         no: ['청소는 못','청소를 못','청소도 못','빨래를 못','빨래는 못','집안일이 힘','집안일을 못'] },

  S1:  { yes:['날마다 전화','전화해 줘','자주 전화','전화가 자주','전화는 자주','자주 연락'],
         no: ['전화도 없','전화도 안','연락이 없','연락도 없','연락이 끊','연락이 뜸','전화가 뜸'] },
  S2:  { yes:['경로당 매일','경로당에 매일','경로당','마실 다니','마실 나가','매일 나가','동네 한 바퀴'],
         no: ['경로당 안 가','경로당도 안','집에만 있','안 나가','나가기 싫','방에만 있','문밖에 안','나갈 일이 없'] },
  S3:  { yes:['이장님이 도와','이장이 도와','도와줄 사람은 있','부탁할 사람은 있','딸이 도와','아들이 도와','이웃이 도와'],
         no: ['부탁할 사람이 없','부탁할 사람도 없','도와줄 사람이 없','도와줄 사람도 없','부를 사람이 없'] },
  S4:  { yes:['옆집이랑 자주','옆집하고 자주','이웃이 들러','옆집에서 들러','이웃들이랑','사람들이랑 노'],
         no: ['옆집도 비','이웃이 없','이웃도 다 떠','왕래가 없','오는 사람도 없','찾아오는 사람이 없','찾아오는 사람도 없'] }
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
  { ph: '입맛은 어떠',        itemId: 'N4',  affirm: null  },

  { ph: '며칠인지 아',        itemId: 'C1',  affirm: 'yes' },
  { ph: '어딘지 아',          itemId: 'C2',  affirm: 'yes' },
  { ph: '세 단어 기억나',     itemId: 'C3',  affirm: 'yes' },
  { ph: '들은 것도 자주 잊',  itemId: 'C4',  affirm: 'yes' },
  { ph: '옷은 혼자',          itemId: 'A1',  affirm: 'yes' },
  { ph: '씻는 건 혼자',       itemId: 'A2',  affirm: 'yes' },
  { ph: '화장실은 혼자',      itemId: 'A3',  affirm: 'yes' },
  { ph: '진지는 직접',        itemId: 'A4',  affirm: 'yes' },
  { ph: '장은 직접',          itemId: 'A5',  affirm: 'yes' },
  { ph: '청소는 직접',        itemId: 'A6',  affirm: 'yes' },
  { ph: '연락은 자주',        itemId: 'S1',  affirm: 'yes' },
  { ph: '부탁할 사람은 있',   itemId: 'S3',  affirm: 'yes' },
  { ph: '이웃하고는 왕래',    itemId: 'S4',  affirm: 'yes' }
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
var ALERT_WORDS = ['자살', '죽었으면', '죽고 싶', '사라지고 싶', '살기가 싫', '살기 싫', '끝내고 싶',
                   '죽어야', '없어지고 싶', '사는 게 뭔 의미'];
/* "배고파 죽겠어" 같은 말버릇은 위 말에 걸리지 않는다. '죽겠'을 넣지 않은 까닭이다. */

var ALERT_MESSAGE = '위험 표현이 확인되었습니다. 담당 간호사에게 즉시 공유하고, 필요하면 자살예방상담전화 109로 연계하세요.';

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

/* =========================================================================
   점수: 좋은 쪽으로 답한 문항 수 ÷ 답한 문항 수 × 100 (반올림)
   답한 문항이 절반 미만이면 점수를 내지 않는다(null = 확인 필요).
   문항 응답 비율이며 진단 점수가 아니다 (시연용 기준).
   ========================================================================= */
var SCALE_TOTAL = {};
ITEMS.forEach(function (it) { SCALE_TOTAL[it.domain] = (SCALE_TOTAL[it.domain] || 0) + 1; });

function scoreOf(key, tally) {
  if (!tally || !tally.answered || tally.answered < SCALE_TOTAL[key] / 2) return null;
  return Math.round(tally.good / tally.answered * 100);
}

/* 답 모음 { itemId: 'yes'|'no' } → 척도별 { good, answered } */
function tallyAnswers(answers) {
  var out = {};
  SCALES.forEach(function (d) { out[d.key] = { good: 0, answered: 0 }; });
  ITEMS.forEach(function (it) {
    var a = answers[it.id];
    if (!a) return;
    out[it.domain].answered++;
    if (a !== it.bad) out[it.domain].good++;
  });
  return out;
}

/* =========================================================================
   위험순위. 평균은 쓰지 않는다(한 영역이 아주 나빠도 가려지기 때문).
   x = { scores:{척도:점수|null}, alert, fall, livesAlone, worry,
         alertNow: 오늘 방문에서 위험 표현이 나왔는가, alarm: 기기 경보가 울리는 중인가 }
   ========================================================================= */
var TIER = {
  urgent: { key: 'urgent', label: '긴급',   order: 0 },
  high:   { key: 'high',   label: '고위험', order: 1 },
  watch:  { key: 'watch',  label: '관찰',   order: 2 },
  stable: { key: 'stable', label: '안정',   order: 3 }
};
var RISK_TABLE = [
  { tier: 'urgent', conds: ['기기 경보가 울림', '오늘 방문에서 위험 표현 감지'] },
  { tier: 'high',   conds: ['위험 표현 감지', '40점 미만 척도 2개 이상', '낙상 경험 + 혼자 삶'] },
  { tier: 'watch',  conds: ['40점 미만 척도 1개', '60점 미만 척도 있음', '간호사 소견 「많이 걱정됨」',
                            '확인 못 한 척도 3개 이상 (정보 부족)'] },
  { tier: 'stable', conds: ['그 외'] }
];

function riskOf(x) {
  var low40 = [], low60 = [], unknown = 0, lowest = 101;
  SCALES.forEach(function (d) {
    var v = x.scores[d.key];
    if (v == null) { unknown++; return; }
    if (v < lowest) lowest = v;
    if (v < 40) low40.push(d.label + ' ' + v + '점');
    else if (v < 60) low60.push(d.label + ' ' + v + '점');
  });
  var why = [], tier;
  if (x.alert) why.push('위험 표현 감지');
  if (x.fall && x.livesAlone) why.push('낙상 경험 + 혼자 삶');
  if (low40.length >= 2) why.push(low40.join(' · '));
  if (x.alarm) why.unshift('기기 경보: 거실 낙상 감지');
  if (why.length) tier = (x.alarm || x.alertNow) ? 'urgent' : 'high';
  else {
    if (low40.length) why.push(low40[0]);
    if (low60.length) why.push(low60.join(' · '));
    if (x.worry === '많이 걱정됨') why.push('간호사 소견 「많이 걱정됨」');
    /* 모르는 것이 많으면 안정이라고 단정하지 않는다 */
    if (!why.length && unknown >= 3) why.push('확인 못 한 척도 ' + unknown + '개');
    tier = why.length ? 'watch' : 'stable';
    if (!why.length) why.push('60점 미만 척도 없음');
  }
  return { tier: tier, why: why.join(' · '), low40: low40.length, lowest: lowest,
           unknown: unknown, lackInfo: unknown >= 3, alert: !!x.alert };
}

/* 먼저 갈 순서: 순위 → 위험 표현 → 40점 미만 개수 → 가장 낮은 점수 → 혼자 삶 → 방문한 지 오래된 순 */
function compareRisk(a, b) {
  function key(p) {
    return [TIER[p.risk.tier].order, p.risk.alert ? 0 : 1, -p.risk.low40, p.risk.lowest,
            p.livesAlone ? 0 : 1, p.lastVisit, p.id];
  }
  var x = key(a), y = key(b);
  for (var i = 0; i < x.length; i++) {
    if (x[i] < y[i]) return -1;
    if (x[i] > y[i]) return 1;
  }
  return 0;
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
  SCALES: SCALES, SCALE_TOTAL: SCALE_TOTAL, DOMAIN_META: DOMAIN_META,
  ITEMS: ITEMS, ITEM_BY_ID: ITEM_BY_ID,
  TIER: TIER, RISK_TABLE: RISK_TABLE,
  ALERT_MESSAGE: ALERT_MESSAGE,
  analyzeUtterance: analyzeUtterance, analyzeTurn: analyzeTurn,
  detectQuestion: detectQuestion, findAlertWords: findAlertWords,
  scoreOf: scoreOf, tallyAnswers: tallyAnswers,
  riskOf: riskOf, compareRisk: compareRisk,
  evidenceHTML: evidenceHTML
};
