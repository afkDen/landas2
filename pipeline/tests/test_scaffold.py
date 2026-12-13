def test_pipeline_environment_imports():
    import osmium
    import shapely

    assert osmium.__name__ == "osmium"
    assert shapely.__name__ == "shapely"
