shader_type spatial;
render_mode unshaded, blend_add, depth_draw_never, cull_disabled;

uniform vec4 beam_color : source_color = vec4(0.95, 0.80, 0.38, 1.0);
uniform float intensity : hint_range(0.0, 1.0) = 0.16;
uniform float shimmer_speed : hint_range(0.0, 5.0) = 1.2;

void fragment() {
	// UV.y = 0 at top tip (fixture), 1 at bottom wide base
	float vertical_fade = smoothstep(0.0, 0.12, UV.y) * (1.0 - smoothstep(0.45, 1.0, UV.y));
	float view_dot = abs(dot(normalize(NORMAL), normalize(VIEW)));
	float edge_soft = pow(view_dot, 1.65);
	float dust = 0.88 + 0.12 * sin(UV.y * 14.0 - TIME * shimmer_speed + UV.x * 6.28318);
	float alpha = vertical_fade * edge_soft * intensity * dust;
	ALBEDO = beam_color.rgb * alpha;
	ALPHA = alpha;
}
