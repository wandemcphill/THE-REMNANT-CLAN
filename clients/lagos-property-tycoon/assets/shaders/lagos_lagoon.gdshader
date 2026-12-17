shader_type spatial;
render_mode specular_schlick_ggx, cull_disabled;

// Lagos lagoon: two crossing swells, a warm dusk glint, no screen reads (GL Compatibility safe).
uniform vec4 deep_color : source_color = vec4(0.012, 0.045, 0.07, 1.0);
uniform vec4 shallow_color : source_color = vec4(0.05, 0.28, 0.30, 1.0);
uniform vec4 glint_color : source_color = vec4(1.0, 0.72, 0.38, 1.0);
uniform float wave_speed = 0.28;
uniform float wave_scale = 7.0;

void fragment() {
	vec2 uv = UV * wave_scale;
	float a = sin(uv.x * 6.2 + TIME * wave_speed);
	float b = sin(uv.y * 5.1 - TIME * wave_speed * 0.82);
	float c = sin((uv.x + uv.y) * 3.4 + TIME * wave_speed * 0.45);
	float swell = a * 0.45 + b * 0.35 + c * 0.2;
	float crest = smoothstep(0.35, 0.95, swell);
	vec3 water = mix(deep_color.rgb, shallow_color.rgb, swell * 0.5 + 0.5);
	ALBEDO = water;
	ROUGHNESS = mix(0.22, 0.08, crest);
	METALLIC = 0.12;
	SPECULAR = 0.55;
	EMISSION = glint_color.rgb * crest * 0.22 + shallow_color.rgb * 0.05;
}
