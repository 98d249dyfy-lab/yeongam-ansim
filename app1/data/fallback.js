/* data/fallback.js — index.html 을 file:// 로 열 때 fetch 가 막히므로
   data/*.json 과 똑같은 내용을 여기에 한 번 더 둔다.
   JSON 을 고치면 `python3 tools/build_fallback.py` 로 이 파일을 다시 만든다. */
window.FALLBACK_PATIENTS = [
  {
    "id": "P-SH-0012",
    "name": "김순자",
    "age": 82,
    "town": "서호면",
    "livesAlone": true,
    "lastVisit": null,
    "firstVisit": true,
    "note": "고혈압·당뇨 약 복용. 작년 겨울 마당에서 낙상 이력.",
    "audio": "",
    "voiceBaseline": {
      "date": "2026-11-24",
      "speechRate": 3.8,
      "pauseSec": 1.1,
      "pitchRangeHz": 38,
      "volumeRms": 0.12
    }
  },
  {
    "id": "P-GJ-0031",
    "name": "박말순",
    "age": 79,
    "town": "금정면",
    "livesAlone": true,
    "lastVisit": "2026-11-24",
    "firstVisit": false,
    "note": "대체로 안정적. 경로당 자주 나가심.",
    "audio": "",
    "voiceBaseline": null
  },
  {
    "id": "P-SJ-0007",
    "name": "이봉수",
    "age": 85,
    "town": "시종면",
    "livesAlone": false,
    "lastVisit": "2026-12-01",
    "firstVisit": false,
    "note": "배우자와 거주. 무릎 통증 호소.",
    "audio": "",
    "voiceBaseline": {
      "date": "2026-12-01",
      "speechRate": 3.5,
      "pauseSec": 1.3,
      "pitchRangeHz": 30,
      "volumeRms": 0.11
    }
  }
];

window.FALLBACK_SCRIPT = {
  "_note": "시연용 임시 대본. 실제 대사·녹음은 나중에 교체한다. t/end = 녹음 파일 기준 시작·끝 시각(초). voice = 녹음 파일이 없을 때 쓰는 미리 정한 말투 값 (어르신 발화에만).",
  "P-SH-0012": [
    {
      "t": 0.0,
      "end": 5.9,
      "speaker": "방문자",
      "text": "어머니, 저 보건소에서 나온 이은정이어요. 요새 좀 어떠세요?"
    },
    {
      "t": 8.7,
      "end": 12.4,
      "speaker": "어르신",
      "text": "아이고, 그냥 그러지 뭐.",
      "voice": {
        "speechRate": 3.0,
        "pitchRangeHz": 22,
        "volumeRms": 0.104
      }
    },
    {
      "t": 13.3,
      "end": 16.3,
      "speaker": "방문자",
      "text": "진지는 하루에 몇 번이나 드세요?"
    },
    {
      "t": 19.1,
      "end": 24.1,
      "speaker": "어르신",
      "text": "요새는 입맛이 읎어서 한 끼만 먹어.",
      "voice": {
        "speechRate": 2.9,
        "pitchRangeHz": 24,
        "volumeRms": 0.1
      }
    },
    {
      "t": 25.0,
      "end": 27.6,
      "speaker": "방문자",
      "text": "어디 쑤시는 데는 없으세요?"
    },
    {
      "t": 30.4,
      "end": 35.1,
      "speaker": "어르신",
      "text": "허리가 쑤시고 무릎도 시큰거려.",
      "voice": {
        "speechRate": 3.1,
        "pitchRangeHz": 22,
        "volumeRms": 0.108
      }
    },
    {
      "t": 36.0,
      "end": 39.0,
      "speaker": "방문자",
      "text": "작년 겨울엔 안 미끄러지셨어요?"
    },
    {
      "t": 41.8,
      "end": 51.1,
      "speaker": "어르신",
      "text": "작년 겨울에 마당에서 자빠졌잖어. 그 뒤로 겁이 나서 조심스러워.",
      "voice": {
        "speechRate": 3.0,
        "pitchRangeHz": 24,
        "volumeRms": 0.104
      }
    },
    {
      "t": 52.0,
      "end": 55.5,
      "speaker": "방문자",
      "text": "바깥엔 자주 나가세요? 경로당은요?"
    },
    {
      "t": 58.3,
      "end": 63.0,
      "speaker": "어르신",
      "text": "인자 나가기 싫어. 집에만 있제.",
      "voice": {
        "speechRate": 2.9,
        "pitchRangeHz": 22,
        "volumeRms": 0.1
      }
    },
    {
      "t": 63.9,
      "end": 66.5,
      "speaker": "방문자",
      "text": "요즘 웃을 일은 좀 있으세요?"
    },
    {
      "t": 69.3,
      "end": 76.6,
      "speaker": "어르신",
      "text": "웃을 일이 뭐 있간디. 하루가 어떻게 가는지도 몰라.",
      "voice": {
        "speechRate": 3.1,
        "pitchRangeHz": 24,
        "volumeRms": 0.108
      }
    },
    {
      "t": 77.5,
      "end": 79.7,
      "speaker": "방문자",
      "text": "요즘 마음은 편하세요?"
    },
    {
      "t": 82.5,
      "end": 87.8,
      "speaker": "어르신",
      "text": "마음이 안 편해. 속이 상해서 그러제.",
      "voice": {
        "speechRate": 3.0,
        "pitchRangeHz": 22,
        "volumeRms": 0.104
      }
    },
    {
      "t": 88.7,
      "end": 90.7,
      "speaker": "방문자",
      "text": "밤에 잠은 잘 오세요?"
    },
    {
      "t": 93.5,
      "end": 99.5,
      "speaker": "어르신",
      "text": "잠이 안 와. 밤에 두세 번씩 깨서 화장실 가.",
      "voice": {
        "speechRate": 2.9,
        "pitchRangeHz": 24,
        "volumeRms": 0.1
      }
    },
    {
      "t": 100.4,
      "end": 103.0,
      "speaker": "방문자",
      "text": "일어날 때 핑 돌진 않으세요?"
    },
    {
      "t": 105.8,
      "end": 111.5,
      "speaker": "어르신",
      "text": "일어날 때 어지러워서 한참 붙잡고 있어.",
      "voice": {
        "speechRate": 3.1,
        "pitchRangeHz": 22,
        "volumeRms": 0.108
      }
    },
    {
      "t": 112.4,
      "end": 114.6,
      "speaker": "방문자",
      "text": "약은 잘 챙겨 드시고요?"
    },
    {
      "t": 117.4,
      "end": 122.7,
      "speaker": "어르신",
      "text": "가끔 깜빡하고 약을 안 먹을 때가 있어.",
      "voice": {
        "speechRate": 3.0,
        "pitchRangeHz": 24,
        "volumeRms": 0.104
      }
    },
    {
      "t": 123.6,
      "end": 127.3,
      "speaker": "방문자",
      "text": "이는 괜찮으세요? 딱딱한 것도 드세요?"
    },
    {
      "t": 130.1,
      "end": 135.1,
      "speaker": "어르신",
      "text": "이가 시원찮아서 딱딱한 건 못 씹어.",
      "voice": {
        "speechRate": 2.9,
        "pitchRangeHz": 22,
        "volumeRms": 0.1
      }
    },
    {
      "t": 136.0,
      "end": 139.0,
      "speaker": "방문자",
      "text": "그래도 요즘 마음은 좀 편하세요?"
    },
    {
      "t": 141.8,
      "end": 144.1,
      "speaker": "어르신",
      "text": "괜찮어, 됐어.",
      "voice": {
        "speechRate": 3.1,
        "pitchRangeHz": 24,
        "volumeRms": 0.108
      }
    }
  ],
  "P-GJ-0031": [
    {
      "t": 0.0,
      "end": 3.0,
      "speaker": "방문자",
      "text": "어머니, 요즘 어떻게 지내세요?"
    },
    {
      "t": 3.9,
      "end": 8.3,
      "speaker": "어르신",
      "text": "경로당 매일 가. 사람들이랑 노니께 좋제.",
      "voice": {
        "speechRate": 4.1,
        "pitchRangeHz": 41,
        "volumeRms": 0.136
      }
    },
    {
      "t": 9.2,
      "end": 11.8,
      "speaker": "방문자",
      "text": "어디 아픈 데는 없으시고요?"
    },
    {
      "t": 12.7,
      "end": 15.4,
      "speaker": "어르신",
      "text": "아픈 데는 없어. 괜찮아.",
      "voice": {
        "speechRate": 4.0,
        "pitchRangeHz": 43,
        "volumeRms": 0.132
      }
    },
    {
      "t": 16.3,
      "end": 19.3,
      "speaker": "방문자",
      "text": "작년 겨울엔 안 미끄러지셨어요?"
    },
    {
      "t": 20.2,
      "end": 23.1,
      "speaker": "어르신",
      "text": "안 넘어졌어. 조심히 댕겨.",
      "voice": {
        "speechRate": 4.2,
        "pitchRangeHz": 41,
        "volumeRms": 0.14
      }
    },
    {
      "t": 24.0,
      "end": 25.7,
      "speaker": "방문자",
      "text": "진지는 잘 드세요?"
    },
    {
      "t": 26.6,
      "end": 29.5,
      "speaker": "어르신",
      "text": "밥은 잘 먹어. 입맛도 좋고.",
      "voice": {
        "speechRate": 4.1,
        "pitchRangeHz": 43,
        "volumeRms": 0.136
      }
    },
    {
      "t": 30.4,
      "end": 32.4,
      "speaker": "방문자",
      "text": "밤에 잠은 잘 오세요?"
    },
    {
      "t": 33.3,
      "end": 36.2,
      "speaker": "어르신",
      "text": "잠은 잘 자. 아침까지 쭉 자.",
      "voice": {
        "speechRate": 4.0,
        "pitchRangeHz": 41,
        "volumeRms": 0.132
      }
    }
  ],
  "P-SJ-0007": [
    {
      "t": 0.0,
      "end": 2.8,
      "speaker": "방문자",
      "text": "어르신, 무릎은 좀 어떠세요?"
    },
    {
      "t": 4.2,
      "end": 8.3,
      "speaker": "어르신",
      "text": "무릎이 쑤셔서 걸을 때 휘청거려.",
      "voice": {
        "speechRate": 3.4,
        "pitchRangeHz": 29,
        "volumeRms": 0.112
      }
    },
    {
      "t": 9.2,
      "end": 12.0,
      "speaker": "방문자",
      "text": "작년에 넘어지신 적 있으세요?"
    },
    {
      "t": 13.4,
      "end": 16.6,
      "speaker": "어르신",
      "text": "작년에 한 번 미끄러졌어.",
      "voice": {
        "speechRate": 3.3,
        "pitchRangeHz": 31,
        "volumeRms": 0.108
      }
    },
    {
      "t": 17.5,
      "end": 19.2,
      "speaker": "방문자",
      "text": "진지는 잘 드세요?"
    },
    {
      "t": 20.6,
      "end": 24.4,
      "speaker": "어르신",
      "text": "할멈이 해주니께 밥은 잘 먹어.",
      "voice": {
        "speechRate": 3.5,
        "pitchRangeHz": 29,
        "volumeRms": 0.116
      }
    },
    {
      "t": 25.3,
      "end": 27.5,
      "speaker": "방문자",
      "text": "요즘 마음은 편하세요?"
    },
    {
      "t": 28.9,
      "end": 32.7,
      "speaker": "어르신",
      "text": "마음은 편해. 심심하진 않고.",
      "voice": {
        "speechRate": 3.4,
        "pitchRangeHz": 31,
        "volumeRms": 0.112
      }
    }
  ],
  "_ALERT_TEST": [
    {
      "t": 0.0,
      "end": 3.7,
      "speaker": "방문자",
      "text": "어머니, 요즘 마음 쓰이는 일 있으세요?"
    },
    {
      "t": 6.3,
      "end": 12.3,
      "speaker": "어르신",
      "text": "그냥 죽고 싶어. 사는 게 뭔 의미가 있간디.",
      "voice": {
        "speechRate": 3.0,
        "pitchRangeHz": 22,
        "volumeRms": 0.104
      }
    }
  ]
};
