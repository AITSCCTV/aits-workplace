<?php
/**
 * Plugin Name: AITS Content Studio Blog Connection
 * Description: Scoped Content Studio publishing with Thai and English article versions.
 * Version: 1.0.0
 * Requires PHP: 7.4
 */
defined('ABSPATH') || exit;

add_action('admin_menu', function () {
    add_options_page('Content Studio', 'Content Studio', 'manage_options', 'aits-content-studio', 'aits_blog_settings_page');
});
function aits_blog_settings_page() {
    if (!current_user_can('manage_options')) { return; }
    $token = '';
    if (isset($_POST['aits_generate_token'])) {
        check_admin_referer('aits_blog_token');
        $token = bin2hex(random_bytes(32));
        update_option('aits_blog_token_hash', hash('sha256', $token), false);
        update_option('aits_blog_author', get_current_user_id(), false);
    }
    echo '<div class="wrap"><h1>AITS Content Studio Blog Connection</h1><p>This connection can create Content Studio blog articles and their branded images only. It cannot change users, plugins, settings or unrelated posts.</p>';
    echo '<p>Blog auto-publishing is controlled separately in AITS Workspace. Creating a connection does not publish anything.</p>';
    if ($token) { echo '<div class="notice notice-success"><p>Copy this token into Cloudflare Worker <strong>aits-api</strong> as the secret <strong>CONTENT_STUDIO_WORDPRESS_TOKEN</strong>. It is shown only once.</p><input aria-label="WordPress connection token" type="text" readonly style="width:640px;max-width:100%" value="' . esc_attr($token) . '"></div>'; }
    echo '<p>Connection token: ' . (get_option('aits_blog_token_hash') ? 'Created' : 'Not created') . '</p><form method="post">';
    wp_nonce_field('aits_blog_token');
    submit_button(get_option('aits_blog_token_hash') ? 'Replace connection token' : 'Create connection token', 'primary', 'aits_generate_token');
    echo '</form><p>Replacing the token disconnects the old connection until the new token is saved in Cloudflare.</p></div>';
}
function aits_blog_auth($request) {
    $header = $request->get_header('authorization');
    $hash = get_option('aits_blog_token_hash');
    if (!$hash || !preg_match('/^Bearer ([a-f0-9]{64})$/D', $header, $m) || !hash_equals($hash, hash('sha256', $m[1]))) {
        return new WP_Error('aits_unauthorized', 'Connection authorization required.', array('status' => 401));
    }
    return true;
}
add_action('rest_api_init', function () {
    register_rest_route('aits-studio/v1', '/status', array('methods' => 'GET', 'permission_callback' => 'aits_blog_auth', 'callback' => function () {
        $ready = function_exists('aits_ui_data') && defined('AITS_UI_DYNAMIC_DATA');
        return new WP_REST_Response(array('ok' => $ready, 'languages' => array('th','en'), 'themeReady' => $ready, 'version' => '1.0.0'), $ready ? 200 : 503);
    }));
    register_rest_route('aits-studio/v1', '/articles', array('methods' => 'POST', 'permission_callback' => 'aits_blog_auth', 'callback' => 'aits_blog_ingest'));
});
function aits_blog_result($id) {
    $en = get_post_meta($id, '_aits_studio_en', true);
    return array('ok' => true, 'postId' => $id, 'status' => get_post_status($id), 'urls' => array('th' => get_permalink($id), 'en' => home_url($en['href'])));
}
function aits_blog_ingest($request) {
    if (strlen($request->get_body()) > 14000000) { return new WP_Error('aits_size', 'Article package is too large.', array('status'=>413)); }
    $data = $request->get_json_params();
    if (!is_array($data) || empty($data['id']) || !preg_match('/^[a-zA-Z0-9_-]{1,100}$/D', $data['id']) || !isset($data['mode']) || !in_array($data['mode'], array('publish','draft','validate'), true)) { return new WP_Error('aits_input', 'Invalid article package.', array('status'=>400)); }
    foreach (array('th','en') as $language) {
        $a = isset($data[$language]) ? $data[$language] : null;
        if (!is_array($a) || !isset($a['title'],$a['body'],$a['description']) || !is_string($a['title']) || !is_string($a['body']) || !is_string($a['description']) || strlen(trim($a['title']))<1 || strlen($a['title'])>1200 || strlen($a['body'])<200 || strlen($a['body'])>300000 || strlen($a['description'])>2000) { return new WP_Error('aits_article','Both complete language versions are required.',array('status'=>400)); }
    }
    $bytes = isset($data['imageBase64']) && is_string($data['imageBase64']) ? base64_decode($data['imageBase64'], true) : false;
    if (!$bytes || strlen($bytes)>8000000 || substr($bytes,0,3)!=="\xff\xd8\xff" || !@getimagesizefromstring($bytes)) { return new WP_Error('aits_image','A valid JPEG is required.',array('status'=>400)); }
    if (!defined('AITS_UI_DYNAMIC_DATA')) { return new WP_Error('aits_theme','Bilingual theme connection is not ready.',array('status'=>503)); }
    if ($data['mode']==='validate') { return array('ok'=>true,'validated'=>true,'languages'=>array('th','en'),'published'=>false); }
    $key = hash('sha256', $data['id']); $lock = 'aits_blog_lock_' . $key;
    // Database-enforced unique option prevents concurrent duplicate deliveries.
    if (!add_option($lock, time(), '', false)) {
        if ((int)get_option($lock) < time()-600) { delete_option($lock); }
        return new WP_Error('aits_busy','Article is being processed. Retry later.',array('status'=>409));
    }
    try {
        $slug = 'studio-' . strtolower($data['id']);
        $existing = get_posts(array('post_type'=>'post','post_status'=>'any','meta_key'=>'_aits_studio_id','meta_value'=>$data['id'],'numberposts'=>1));
        if (!$existing) { $existing = get_posts(array('post_type'=>'post','post_status'=>'any','name'=>$slug,'numberposts'=>1)); }
        $id = $existing ? $existing[0]->ID : 0;
        if ($id && get_post_status($id)==='publish') { return aits_blog_result($id); }
        if ($id && get_post_meta($id,'_aits_studio_id',true) !== $data['id']) { return new WP_Error('aits_collision','Article identifier is already in use.',array('status'=>409)); }
        if (!$id) {
            $id = wp_insert_post(array('post_type'=>'post','post_status'=>'draft','post_author'=>(int)get_option('aits_blog_author'), 'post_name'=>$slug,'post_title'=>sanitize_text_field($data['th']['title']),'post_content'=>wp_kses_post($data['th']['body']),'post_excerpt'=>sanitize_text_field($data['th']['description']),'meta_input'=>array('_aits_studio_id'=>$data['id'])), true);
            if (is_wp_error($id)) { return $id; }
        }
        $media = get_post_thumbnail_id($id);
        if (!$media) {
            require_once ABSPATH . 'wp-admin/includes/file.php';
            require_once ABSPATH . 'wp-admin/includes/media.php';
            require_once ABSPATH . 'wp-admin/includes/image.php';
            $tmp = wp_tempnam('aits-studio.jpg'); file_put_contents($tmp,$bytes);
            $media = media_handle_sideload(array('name'=>$slug.'.jpg','tmp_name'=>$tmp),$id);
            if (is_wp_error($media)) { @unlink($tmp); return $media; }
            set_post_thumbnail($id,$media);
            update_post_meta($media,'_wp_attachment_image_alt',sanitize_text_field($data['th']['title']));
        }
        $figure = '<figure>' . wp_get_attachment_image($media,'large',false,array('loading'=>'lazy')) . '</figure>';
        $en = array('title'=>sanitize_text_field($data['en']['title']),'body'=>$figure.wp_kses_post($data['en']['body']),'description'=>sanitize_text_field($data['en']['description']),'href'=>'/en/articles/'.$id.'-'.$slug.'/');
        update_post_meta($id,'_aits_studio_en',$en);
        update_post_meta($id,'_yoast_wpseo_metadesc',sanitize_text_field($data['th']['description']));
        $result = wp_update_post(array('ID'=>$id,'post_title'=>sanitize_text_field($data['th']['title']),'post_content'=>$figure.wp_kses_post($data['th']['body']),'post_excerpt'=>sanitize_text_field($data['th']['description']),'post_status'=>$data['mode']),true);
        if (is_wp_error($result)) { return $result; }
        if (function_exists('rocket_clean_domain')) { rocket_clean_domain(); }
        return aits_blog_result($id);
    } finally { delete_option($lock); }
}
// Add live translations to the existing theme's route, archive, SEO and sitemap data.
add_filter('aits_ui_dynamic_data', function ($data,$name) {
    if (!in_array($name,array('routes','articles-en'),true)) { return $data; }
    $posts = get_posts(array('post_type'=>'post','post_status'=>'publish','has_password'=>false,'meta_key'=>'_aits_studio_en','posts_per_page'=>-1));
    $style = 'ui.css';
    if ($name==='routes') { foreach ($data as $route) { if ($route['kind']==='article' && !empty($route['stylesheet'])) { $style=$route['stylesheet']; break; } } }
    foreach ($posts as $post) {
        $en=get_post_meta($post->ID,'_aits_studio_en',true);if (!is_array($en)||empty($en['href'])) { continue; }
        if ($name==='articles-en') { $data[$post->ID]=$en; }
        else {
            $data[$en['href']]=array('id'=>$post->ID,'kind'=>'article','language'=>'en','path'=>$en['href'],'stylesheet'=>$style);
            $th_path = rawurldecode((string)wp_parse_url(get_permalink($post),PHP_URL_PATH));
            $th_path = '/' . trim($th_path,'/') . '/';
            $data[$th_path]=array('id'=>$post->ID,'kind'=>'article','language'=>'th','path'=>$th_path,'stylesheet'=>$style);
        }
    }
    return $data;
},10,2);
