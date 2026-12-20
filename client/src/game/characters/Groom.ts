import * as T from 'three'

// Every Blender lock carries a longitudinal UV, a tint and a grey-hair mask.
// Fade fine fibres at distance so they don't sparkle in the corridor.
export function locks(spring: { value: number }) {
  const m = new T.MeshStandardMaterial({
    vertexColors: true,
    alphaToCoverage: true,
    transparent: true,
    forceSinglePass: true,
    side: T.DoubleSide,
    roughness: 0.56,
    envMapIntensity: 0.33,
  })
  m.customProgramCacheKey = () => 'combed-locks'
  m.onBeforeCompile = (shader) => {
    shader.uniforms.uSway = spring
    shader.vertexShader =
      'uniform float uSway; varying vec2 strand;\n' +
      shader.vertexShader.replace(
        '#include <begin_vertex>',
        `#include <begin_vertex>
        strand=uv;
        transformed.x+=uSway*.0037*smoothstep(.022,.137,position.y);
      `,
      )
    shader.fragmentShader =
      'varying vec2 strand;\n' +
      shader.fragmentShader
        .replace(
          '#include <color_fragment>',
          `
        float u=strand.x+.018*sin(strand.y*6.+vColor.b*8.);
        // Break up the outer margins of each ribbon into narrower tufts.
        float edge = abs(strand.x-.5)*2.;
        float streak=fract(31.47*fract(floor(u*32.)*.7548+vColor.b));
        float width = clamp(fwidth(edge), .055, .2);
        float boundary = .78+.18*streak;
        if(vColor.b>.0) diffuseColor.a *= 1.-smoothstep(boundary-width,boundary+width,edge);
        if(diffuseColor.a<.015) discard;
        float fine = sin(u*128.)+.5*cos(u*246.)+.75*sin(75.*u);
        float fiber = 1.+.34*fine*(1.-smoothstep(.012,.065,fwidth(u)));
        vec3 tone = mix(vec3(.038,.025,.018),vec3(.12,.11,.09),vColor.g);
        diffuseColor.rgb=tone*vColor.r*fiber*(.64+.36*sin(strand.y*3.14159));
      `,
        )
        .replace(
          '#include <opaque_fragment>',
          `
        vec3 shine = reflectedLight.directSpecular+reflectedLight.indirectSpecular;
        float rim=pow(1.-abs(dot(normal,normalize(vViewPosition))),3.);
        outgoingLight = reflectedLight.directDiffuse+reflectedLight.indirectDiffuse+
          (.138+.14*vColor.r)*fiber*shine/(1.+3.*shine)+
          diffuseColor.rgb*(.14+.87*rim)*vec3(.75,.86,1.);
        #include <opaque_fragment>
      `,
        )
  }
  return m
}
