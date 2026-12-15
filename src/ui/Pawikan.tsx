import { useId } from 'react';

export type TurtleState = 'idle' | 'sleeping' | 'thinking' | 'explaining' | 'success' | 'empty';

const poses = {
  idle: ['rotate(-3 167 132)', 0, 0],
  sleeping: ['translate(-7 27) rotate(13 176 128)', -20, 10],
  thinking: ['translate(-10 -9) rotate(-17 167 132)', -12, 0],
  explaining: ['translate(0 -3) rotate(4 167 132)', -43, -12],
  success: ['translate(-2 -12) rotate(-18 167 132)', 6, -25],
  empty: ['translate(-10 22) rotate(18 167 132)', 12, 14],
} as const;

export function Pawikan({ state }: { state: TurtleState }) {
  const id = useId();
  const paint = (name: string) => 'url(#' + id + name + ')';
  const [head, near, far] = poses[state];
  const asleep = state === 'sleeping';
  const happy = state === 'success';
  const thinking = state === 'thinking';
  const empty = state === 'empty';
  return (
    <>
      <defs>
        <radialGradient id={id + 'shadow'}>
          <stop stopColor="#113646" stopOpacity=".25" />
          <stop offset="1" stopColor="#113646" stopOpacity="0" />
        </radialGradient>
        <radialGradient id={id + 'jade'} cx=".33" cy=".2" r=".82">
          <stop stopColor="#bcf5ce" />
          <stop offset=".46" stopColor="#5ad5aa" />
          <stop offset=".86" stopColor="#18947f" />
          <stop offset=".96" stopColor="#126c67" />
          <stop offset="1" stopColor="#50c7b3" />
        </radialGradient>
        <linearGradient id={id + 'paddle'} x1=".28" y1=".2" x2=".65" y2=".94">
          <stop stopColor="#a2f0bc" />
          <stop offset=".45" stopColor="#4dcea4" />
          <stop offset=".86" stopColor="#117267" />
          <stop offset="1" stopColor="#52b8af" />
        </linearGradient>
        <linearGradient id={id + 'fin'} x1=".2" y1=".1" x2=".68" y2=".94">
          <stop stopColor="#086666" />
          <stop offset=".48" stopColor="#29ad93" />
          <stop offset="1" stopColor="#0b565a" />
        </linearGradient>
        <radialGradient id={id + 'cream'} cx=".6" cy=".2" r=".85">
          <stop stopColor="#fffce3" />
          <stop offset=".62" stopColor="#ffe6a7" />
          <stop offset=".88" stopColor="#dbad72" />
          <stop offset="1" stopColor="#ffe5ad" />
        </radialGradient>
        <radialGradient id={id + 'shell'} cx=".34" cy=".21" r=".79">
          <stop stopColor="#849aea" />
          <stop offset=".46" stopColor="#4a5cb4" />
          <stop offset=".86" stopColor="#263379" />
          <stop offset="1" stopColor="#151f53" />
        </radialGradient>
        <linearGradient id={id + 'edge'} x2=".15" y2="1">
          <stop stopColor="#b8fcd9" />
          <stop offset=".7" stopColor="#64dbbb" />
          <stop offset="1" stopColor="#148679" />
        </linearGradient>
      </defs>
      <ellipse fill={paint('shadow')} cx="129" cy="211" rx="101" ry="16" />
      <g className="pawikan-swim">
        <path fill={paint('fin')} d="M65 147C51 157 33 189 46 188Q82 184 95 155Z" />
        <g transform={'rotate(' + far + ' 169 149)'}>
          <path fill={paint('fin')} d="M151 136C178 125 219 151 239 181C248 195 211 194 185 181Q151 166 151 136" />
          <path fill="#79f2be" opacity=".42" d="M196 152Q220 162 236 180Q217 165 198 161Q192 159 196 152" />
        </g>
        <path fill={paint('cream')} d="M43 137C52 198 184 190 191 133L140 108Z" />
        <path fill="#995c43" opacity=".26" d="M46 145Q90 199 180 151L171 128Z" />
        <path fill={paint('jade')} d="M62 128C47 119 12 134 6 161C4 173 35 169 66 147Z" />
        <path fill="#11736a" opacity=".6" d="M12 162Q31 144 51 145Q23 154 12 162" />
        <path fill={paint('edge')} d="M30 124C40 78 110 55 159 97L185 125C167 162 69 185 30 142Q24 135 30 124" />
        <path
          fill={paint('shell')}
          d="M32 129C38 89 74 60 117 63C154 65 177 94 180 124C158 151 68 171 33 136Q31 134 32 129"
        />
        {/* Scutes turn around the crown. */}
        <path fill="#b4d5ff" opacity=".26" d="M45 104Q70 61 117 66C135 69 109 73 96 81Q73 94 45 104" />
        <path
          fill="none"
          stroke="#16215e"
          opacity=".5"
          strokeWidth="4"
          d="M41 104L61 111Q84 102 89 79L82 70M89 79Q111 70 131 77L138 69M131 77Q137 99 155 104L171 96M155 104L148 141M61 111Q51 128 55 149"
        />
        <path
          fill="none"
          stroke="#c6dcff"
          opacity=".45"
          strokeWidth="2"
          d="M41 107L61 114Q85 104 91 81Q111 73 129 79Q136 100 152 106L145 142M59 114Q50 128 53 148"
        />
        <path fill="#111949" opacity=".32" d="M33 133Q91 159 175 105L180 124C158 151 68 171 33 136Z" />
        <path
          fill="none"
          stroke="#ffedba"
          strokeLinecap="round"
          strokeWidth="8"
          d="M70 150C62 120 123 127 113 109C106 97 86 107 98 88L103 82"
        />
        <circle cx="105" cy="80" r="7" fill="#fff4ce" />
        <g transform={'rotate(' + near + ' 132 157)'}>
          <path
            fill={paint('paddle')}
            d="M151 166C145 193 99 217 70 219C51 220 72 203 86 178C101 150 111 143 129 143C144 143 154 151 151 166"
          />
          <path
            fill="#126f65"
            opacity=".53"
            d="M79 207Q102 190 110 169Q113 164 117 168C116 181 96 200 79 207M101 200Q118 187 124 172Q132 168 131 176Q123 192 101 200"
          />
          <path fill="#dcffdd" opacity=".5" d="M87 180Q104 141 129 146Q109 149 87 180" />
        </g>
        <ellipse cx="153" cy="137" rx="37" ry="24" fill={paint('shadow')} />
        <g transform={head}>
          <g className="pawikan-nod">
            <path
              fill={paint('jade')}
              d="M144 121C139 86 160 57 196 57C229 57 251 82 248 113C245 139 222 157 190 156C167 156 148 144 144 121"
            />
            <path
              fill={paint('cream')}
              d="M154 136C164 128 176 126 190 128Q205 132 218 124Q237 113 247 117C241 144 217 157 190 156Q168 155 154 136"
            />
            <path fill="#fff" opacity=".42" d="M161 81Q173 61 197 62C205 63 201 67 194 67Q175 69 161 81" />
            <g fill="#0a856f" opacity=".54">
              <ellipse cx="159" cy="107" rx="4" ry="5" />
              <circle cx="166" cy="117" r="3.5" />
              <circle cx="156" cy="118" r="2.2" />
              <path d="M190 78Q198 70 205 76Q206 83 197 86Q190 84 190 78M180 82Q184 77 187 82L188 88Q180 89 180 82M209 76Q217 74 217 80L210 84Z" />
            </g>
            <g fill="#112941" stroke="#112941" strokeLinecap="round">
              {asleep || happy ? (
                <path
                  fill="none"
                  strokeWidth="5"
                  d={
                    happy
                      ? 'M174 110Q180 98 188 108M225 104Q230 93 235 102'
                      : 'M174 108Q181 117 188 106M225 102Q231 109 235 100'
                  }
                />
              ) : (
                <g transform={thinking ? 'translate(2 -5)' : empty ? 'translate(-4 5)' : undefined}>
                  <ellipse cx="181" cy="109" rx="6.5" ry="8.5" />
                  <ellipse cx="231" cy="103" rx="5" ry="7.5" />
                  <g fill="#fffce7" stroke="none">
                    <circle cx="179" cy="106" r="2" />
                    <circle cx="230" cy="100" r="1.7" />
                  </g>
                  {thinking && <path fill="none" strokeWidth="3" d="M167 97Q169 92 174 92" />}
                </g>
              )}
              <path
                fill={state === 'explaining' ? '#112941' : 'none'}
                strokeWidth="3.5"
                d={
                  state === 'explaining'
                    ? 'M199 130Q209 134 219 126Q213 144 199 130'
                    : empty
                      ? 'M203 131Q208 133 213 129'
                      : 'M197 130Q207 138 220 125'
                }
              />
              <path strokeWidth="2.8" opacity=".6" d="M206 118l1 1m6 -2l1 -1" />
            </g>
          </g>
        </g>
      </g>
      {asleep && (
        <path
          fill="none"
          stroke="#558eab"
          strokeLinecap="round"
          strokeLinejoin="round"
          strokeWidth="4"
          d="M187 63l10 -2 -8 13 11 -2M205 43l14 -3 -11 18 15 -3"
        />
      )}
      {thinking && (
        <g fill="none" stroke="#459c98" strokeWidth="3">
          <circle cx="139" cy="49" r="4" />
          <circle cx="121" cy="35" r="7" />
        </g>
      )}
    </>
  );
}
