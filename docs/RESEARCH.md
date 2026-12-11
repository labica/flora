# 연구 정리

기준 논문은 Wong, Zongker, Salesin, *Computer-Generated Floral Ornament* (SIGGRAPH 1998)입니다.

## 확인 범위

- 논문 전문은 직접 읽었습니다.
- florilegium과 tikz-flora는 README와 핵심 소스를 읽었습니다.
- flora.alpacasoft.dev는 tikz-flora의 사이트입니다. 페이지 본문은 자바스크립트로 그려져서 내용을 읽지 못했고, 저장소로 대신 확인했습니다.
- Reddit 글 두 개는 자동 수집이 막혀 읽지 못했습니다. 기법은 두 저장소로 확인했습니다.
- 2026-12-11 범용화 조사분(아래 "범용화 방향"과 표의 해당 줄)은 검색 결과와 출판사·저자 페이지 수준으로만 확인했습니다. 원문은 읽지 않았습니다.

## 세 자료의 공통점

| 공통 원리 | Wong 1998 | florilegium | tikz-flora | flora |
|---|---|---|---|---|
| 구조와 렌더링 분리 | 기하 후 스켈레탈 스트로크 | 지오메트리를 Lua로, PDF로 출력 | PGF로 출력 | `Part`와 `Material` |
| 단순한 프록시로 충돌 판정 | 원, 선, 베지어 | 디스크 | 디스크 | 디스크, 선 |
| 가장 큰 빈 원을 먼저 | MAT + 원 부풀리기 | 격자의 자유 반경 | 같은 방식 | 정확한 거리 변환 |
| 줄기 근처에서만 성장 | 거리 ε 이내 | `REACH` | 같은 방식 | `reachLimit` |
| 접선으로 합류, 모티프 축으로 도착 | 의도(intention) | 분기 곡선 | 같은 방식 | `branchTo` |
| 큰 것에서 작은 것으로 | 상태 전제조건 | 단계 + 필러 | 같은 방식 | 5단계 |
| 시드 결정론 | 언급 없음 | mulberry32 | 포크 스트림 | 라벨 포크 |

## 각 자료에서 가져온 장점

- **Wong 1998**: 적응형 클립아트, 제외 목록, 공간 분류(띠, 반개방 경계, 패널, 열린 평면), 벽 폭에 맞춘 사행 주기, 등각 나선 덩굴손, 렌더 스타일 분리.
- **florilegium**: 모티프 표, 성장 재생 애니메이션, 잉크 하나에서 만드는 톤 램프.
- **tikz-flora**: 꽃잎 윤곽 공식, 3D 투영 꽃, 스트림을 라벨로 분리해 색만 바꿔도 형태가 유지되는 방식, 본문 틈새 채우기.

## 이 라이브러리가 더한 것

- 3D 꽃잎 하나로 모든 꽃을 표현하는 통합 모델. 레퍼런스는 꽃 종류별로 그리기 함수가 따로 있습니다.
- 11가지 재질. 레퍼런스는 수채화 중심입니다.
- 임의 영역, 띠와 타일의 이음매 없는 반복, 대칭. 논문이 다음 과제로 남긴 항목입니다.
- `exclude` 상자를 넘는 요소는 배치 전에 거부합니다. 테스트로 검증합니다.
- `identity`와 엠블럼. 파일과 폴더에 고유한 꽃을 줍니다.

논문이 한계로 든 전역 계획 부족은 부분적으로만 해결했습니다. 주 줄기는 영역 뼈대를 따라가지만, 멀리 있는 줄기가 곡선으로 빈 공간을 지나가게 하지는 못합니다.

## 범용화 방향 (2026-12-11 조사)

꽃 전용에서 절차적 문양 생성 범용 라이브러리로 넓히는 안을 검토하려고 찾은 자료입니다. 구조는 아직 정하지 않았습니다.

아래는 조사 당시(키트 분리 전) 코드 기준입니다. 그 뒤 진행은 [GENERALIZE.md](GENERALIZE.md)의 "진행 상황"에 있습니다.

조사 당시 요소와 무관한 부분은 `grow/field.ts`, `grow/region.ts`, `scene/`이었습니다. 나머지는 꽃에 묶여 있었습니다.

- `grow/engine.ts`는 `buildFlower`, `buildLeaf`, `buildSpray`를 직접 부릅니다. `Element.type`과 `PartKind`는 식물 이름으로 고정되어 있습니다.
- `material/materials.ts`는 `Part.kind`(`petal`, `leaf`, `stem`, `anther` 등)에 따라 그리는 법을 나눕니다.
- `compose.ts`의 배치 계획에는 꽃 전제가 들어 있습니다. `Seed.crown`과 `emblem`입니다.

| 질문 | 볼 자료 |
|---|---|
| 요소를 끼우는 API는 어떤 모양인가 | Loi 2017, Deco 2012, Gieseke 2021 |
| 붓터치 | Skeletal Strokes. Wong 1998이 이미 렌더에 쓴 기법입니다 |
| 파도 | 파도 문양을 생성하는 전용 논문은 찾지 못했습니다. Magnetic Curves, Jobard & Lefer 유선, Hausner 방향장, Kaplan 타일링을 조합하는 쪽입니다 |
| 비행기처럼 성장 구조가 없는 요소 | Discrete Element Textures, Calligraphic Packing, RepulsionPak. 흩뿌림과 패킹입니다 |

테마와 연결하면 테마 저장소(S04.090)의 14 Boarding Pass가 비행기, 05 Impasto가 붓터치, 04 Songjeong Swell과 23 Boracay가 파도입니다.

## 관련 논문

표시: **A** 원문 확인, **B** 출판사나 저자 페이지에서 서지 확인(방법은 초록 수준), **C** 2차 출처만 확인.

| 분류 | 논문 | 근거 | 활용 | 상태 |
|---|---|---|---|---|
| 성장 | Xu & Mould, *Magnetic Curves* (CAe 2009) | A | 자기장 입자 궤적으로 장식적 나선 줄기 | 후보 1순위 |
| 성장 | Runions et al., *Modeling and visualization of leaf venation patterns* (SIGGRAPH 2005) | A | 옥신 기반 잎맥 생성 | 후보 |
| 성장 | Runions et al., *Modeling Trees with a Space Colonization Algorithm* (2007) | A | 2D 덩굴 성장 | 후보 |
| 성장 | Bridson, *Fast Poisson disk sampling* (2007) | A | 시드, 흩뿌림 | 후보 |
| 배치 | Saputra et al., *FLOWPAK* (GI 2017) | A | 유선을 따라 요소 배치. 아래 특허 주의 | 보류 |
| 배치 | Saputra et al., *RepulsionPak* (GI 2018) | A | 반발력 패킹 | 보류, 비용 큼 |
| 배치 | Jobard & Lefer, *Evenly-Spaced Streamlines* (1997) | B | 줄기, 해칭 배치 | 후보 |
| 배치 | Anderson, *2D Ornamentation Using a User-Driven Global Planning Strategy* (석사논문, 2007) | A(일부) | 사용자 곡선으로 전역 계획. 위 한계의 직접 후속 | 후보 |
| 배치 | Hamekasi & Samavati, *Persian Floral Patterns Using Circle Packing* (GRAPP 2012) | B | 원 배치로 구조 저장 | 참고 |
| 형태 | Vogel, *A better way to construct the sunflower head* (1979) | C | 씨앗 배치 | **적용** |
| 형태 | Ijiri et al., *Floral diagrams and inflorescences* (SIGGRAPH 2005) | B | 구조와 형상 분리 | **적용** (윤생 데이터) |
| 형태 | Gielis, superformula (2003) | C | 함수 하나로 윤곽 다양화 | 후보 |
| 형태 | Prusinkiewicz & Lindenmayer, *Algorithmic Beauty of Plants* (1990) | B | 요소 내부 구조 참고. 논문은 주 루프에서 L-시스템을 쓰지 않았습니다 | 참고 |
| 재질 | Curtis et al., *Computer-Generated Watercolor* (SIGGRAPH 1997) | A | Kubelka-Munk 합성만 채용 가능 | 레이어 구조만 적용 |
| 재질 | Hobbs, 수채 시뮬레이션 글 (2017, 비학술) | A | 다각형 변위 레이어 | **적용** (`deform`) |
| 재질 | Mould, *A Stained Glass Image Filter* (2003) | A | 납선과 색 선택 | 참고 |
| 재질 | Winkenbach & Salesin, *Rendering Parametric Surfaces in Pen and Ink* (SIGGRAPH 1996) | B | 해칭 밀도 제어 | 참고 |
| 재질 | Ostromoukhov, *Digital Facial Engraving* (SIGGRAPH 1999) | B | 판화 레이어 | 참고 |
| 재질 | Sochorová & Jamriška, *Practical Pigment Mixing* (TOG 2021) | B | Mixbox는 비상업 라이선스로 보고되어 제외 | 제외 |
| 범용 | Gieseke et al., *A Survey of Control Mechanisms for Creative Pattern Generation* (CGF 2021, EG STAR) | B | 반복, 액자, 곡선, 방향성 등 설계 요소별 정리. 범용 API 목차 | 후보 1순위 |
| 범용 | Loi et al., *Programmable 2D Arrangements for Element Texture Design* (TOG 2017) | B | 점·곡선·영역 연산자 스크립트로 배치 정의. 요소와 배치를 나누는 API | 후보 |
| 범용 | Měch & Miller, *The Deco framework for interactive procedural modeling* (JCGT 2012) | C | 절차적 브러시를 플러그인으로 만드는 프레임워크. 내용은 미확인 | 후보 |
| 범용 | Beneš et al., *Guided Procedural Modeling* (EG 2011) | B | 모델을 서로 통신하는 가이드로 나눔. 전역 계획 한계와 연결 | 참고 |
| 범용 | Santoni & Pellacini, *gTangle* (TOG 2016, SIGGRAPH Asia) | B | 다각형을 재귀 분할하는 그룹 문법. 꽃이 아닌 기하 문양 | 후보 |
| 범용 | Kaplan, *Computer Graphics and Geometric Ornamental Design* (박사논문, 2002) | B | 이슬람 별 문양, 에셔 타일링. 띠·타일 반복과 청해파 같은 기하 반복 | 참고 |
| 요소 배치 | Hausner, *Simulating Decorative Mosaics* (SIGGRAPH 2001) | B | 방향장을 따라 타일 정렬. 파도·붓결 방향 배치 | 후보 |
| 요소 배치 | Ma, Wei & Tong, *Discrete Element Textures* (SIGGRAPH 2011) | B | 예시에서 요소 분포 합성. 비행기 같은 임의 요소 흩뿌림 | 참고 |
| 요소 배치 | Xu & Kaplan, *Calligraphic Packing* (GI 2007) | B | 영역을 나눠 요소를 휘어 채움 | 참고 |
| 요소 배치 | Ijiri et al., *An Example-based Procedural System for Element Arrangement* (EG 2008) | B | 예시 기반 합성과 절차적 성장 결합. 아래 특허 주의 | 보류 |
| 요소 배치 | Reinert et al., *Interactive by-example design of artistic packing layouts* (SIGGRAPH Asia 2013) | B | 예시 몇 개로 배치 규칙 추론. GPU 전제 | 참고 |
| 곡선 | Tu et al., *Continuous Curve Textures* (SIGGRAPH Asia 2020) | B | 곡선 연결까지 합성. 파도·덩굴 무늬. 아래 특허 주의 | 보류 |
| 곡선 | Chen et al., *Synthesis of Filigrees for Digital Fabrication* (SIGGRAPH 2016) | B | 골격으로 요소 패킹, 부분 겹침 허용. 제작용 | 참고 |
| 곡선 | Zehnder et al., *Designing Structurally-Sound Ornamental Curve Networks* (SIGGRAPH 2016) | B | 3D 표면 위 제작용 구조 해석 | 참고 |
| 붓 | Hsu, Lee & Wiseman, *Skeletal Strokes* (UIST 1993), Hsu & Lee, *Drawing and Animation Using Skeletal Strokes* (SIGGRAPH 1994) | B | 그림 하나를 경로에 휘어 붙이기. 붓터치·리본 요소 | 후보 1순위 |
| 붓 | Hertzmann, *Painterly Rendering with Curved Brush Strokes of Multiple Sizes* (SIGGRAPH 1998) | B | 큰 붓에서 작은 붓으로 층 쌓기. 이미지 입력 전제라 순서만 참고 | 참고 |
| 붓 | Lu et al., *RealBrush* (SIGGRAPH 2013) | B | 스캔한 실제 붓 자국 합성. 래스터·데이터 기반이라 맞지 않음 | 제외 |

## 주의

- **특허**: 검색 결과에 FLOWPAK 파이프라인과 초록이 비슷한 US 10559061과 US 10403015(*Interactive generation of procedural ornaments*)가 나왔습니다. 상태와 청구항은 확인하지 않았습니다. FLOWPAK식 기능을 넣기 전에 검토가 필요합니다. 2026-12-11 검색에서는 US 10559061의 제목이 *Computerized generation of ornamental designs by placing instances of simple shapes in accordance with a direction guide*로 나왔습니다.
- **특허 (2026-12-11 범용화 조사)**: 검색에서 다음 특허가 나왔습니다. 청구항은 모두 확인하지 않았습니다. 해당 기법을 넣기 전에 상태와 청구항을 확인하세요.
  - US 8457405: Ijiri 외, Adobe. 예시 기반 요소 배치입니다.
  - US 11989806: Continuous Curve Textures입니다.
  - US 8698829: Discrete Element Textures입니다. 검색 요약에는 만료로 나왔지만 확인하지 않았습니다.
  - US 6011536: Hertzmann 페인터리 렌더링입니다. Google Patents에 만료(Expired - Lifetime)로 나옵니다.
- Reinert 2013의 권호는 출처마다 31권과 32권으로 다릅니다.
- 서지 일부는 출처끼리 다릅니다. Vogel 쪽수, Mould 학회 표기 등은 인용 전에 원문을 확인하세요.
- 조사 중 확인되지 않은 후보(예: *Pictures with Polygons*)는 표에서 뺐습니다.
